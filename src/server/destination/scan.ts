import { checkAddress } from './address-guard'
import { detectPixels } from './detect-pixels'
import { extractVisibleText } from './extract-text'
import {
  MAX_PAGE_BYTES,
  MAX_REDIRECTS,
  MIN_VISIBLE_TEXT_CHARS,
  SCAN_TIMEOUT_MS,
  SCANNER_USER_AGENT,
} from './limits'
import { parseHttpUrl, redirectTarget } from './redirect'
import { isDisallowedByRobots } from './robots'
import type { DestinationScan } from './types'

/**
 * Fetch one Destination page and report what it says and which tracking pixels it loads. Every expected outcome,
 * from a bad URL to a timeout, is a variant of DestinationScan; only bugs throw.
 */
export async function scanDestination(url: string): Promise<DestinationScan> {
  const requestedUrl = url.trim()
  const parsed = parseHttpUrl(requestedUrl)
  if (!parsed) return { status: 'unreachable', reason: 'invalid_url', requestedUrl }
  const signal = AbortSignal.timeout(SCAN_TIMEOUT_MS)
  try {
    return await scanPage(parsed, requestedUrl, signal)
  } catch (error) {
    if (signal.aborted || isTimeout(error))
      return { status: 'timed_out', requestedUrl, timeoutMs: SCAN_TIMEOUT_MS }
    return { status: 'unreachable', reason: 'connection_failed', requestedUrl }
  }
}

async function scanPage(url: URL, requestedUrl: string, signal: AbortSignal): Promise<DestinationScan> {
  const refused = await guardAddress(url)
  if (refused) return { ...refused, requestedUrl }
  if (await isDisallowedByRobots(url)) return { status: 'blocked', reason: 'robots', requestedUrl }
  const fetched = await followRedirects(url, signal)
  if (fetched.status !== 'response') return { ...fetched, requestedUrl }
  const { response, finalUrl, redirects } = fetched
  const httpStatus = response.status
  if (isForbidden(httpStatus)) {
    await response.body?.cancel()
    return { status: 'blocked', reason: 'forbidden', requestedUrl, httpStatus }
  }
  if (!response.ok) {
    await response.body?.cancel()
    return { status: 'unreachable', reason: 'http_error', requestedUrl, httpStatus }
  }
  if (!isHtml(response)) {
    await response.body?.cancel()
    return { status: 'no_text', reason: 'not_html', requestedUrl, finalUrl, pixels: [] }
  }
  const body = await readCapped(response)
  const html = decode(body.bytes, response.headers.get('content-type'))
  const pixels = detectPixels(html)
  const extracted = extractVisibleText(html)
  if (extracted.text.length < MIN_VISIBLE_TEXT_CHARS) {
    return { status: 'no_text', reason: 'js_only', requestedUrl, finalUrl, pixels }
  }
  const page = {
    requestedUrl,
    finalUrl,
    httpStatus,
    text: extracted.text,
    truncated: body.truncated || extracted.truncated,
    pixels,
  }
  return redirects.length > 0 ? { status: 'redirected', redirects, ...page } : { status: 'fetched', ...page }
}

type RefusedAddress = { status: 'unreachable'; reason: 'dns_failed' } | { status: 'blocked'; reason: 'private_address' }

type FetchOutcome =
  | { status: 'response'; response: Response; finalUrl: string; redirects: string[] }
  | { status: 'unreachable'; reason: 'too_many_redirects' }
  | RefusedAddress

/** Runs before any request to a host, robots.txt included, so a refused host never sees one. */
async function guardAddress(url: URL): Promise<RefusedAddress | undefined> {
  const address = await checkAddress(url)
  if (address.status === 'dns_failed') return { status: 'unreachable', reason: 'dns_failed' }
  if (address.status === 'private') return { status: 'blocked', reason: 'private_address' }
  return undefined
}

/** Follows redirects by hand so every hop passes the address guard; the caller has already guarded `start`. */
async function followRedirects(start: URL, signal: AbortSignal): Promise<FetchOutcome> {
  const redirects: string[] = []
  let current = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (hop > 0) {
      const refused = await guardAddress(current)
      if (refused) return refused
    }
    const response = await fetch(current, {
      redirect: 'manual',
      signal,
      headers: {
        'user-agent': SCANNER_USER_AGENT,
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
    })
    const next = redirectTarget(response, current)
    if (!next) return { status: 'response', response, finalUrl: current.href, redirects }
    await response.body?.cancel()
    redirects.push(next.href)
    current = next
  }
  return { status: 'unreachable', reason: 'too_many_redirects' }
}

function isForbidden(status: number): boolean {
  return status === 401 || status === 403 || status === 451
}

/** A missing Content-Type is treated as HTML; the text check then decides whether anything was there. */
function isHtml(response: Response): boolean {
  const type = response.headers.get('content-type')?.toLowerCase()
  return !type || type.includes('text/html') || type.includes('application/xhtml+xml')
}

async function readCapped(response: Response): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  if (!response.body) return { bytes: new Uint8Array(), truncated: false }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (total < MAX_PAGE_BYTES) {
    const { done, value } = await reader.read()
    if (done) return { bytes: concat(chunks, total), truncated: false }
    chunks.push(value)
    total += value.byteLength
  }
  await reader.cancel()
  return { bytes: concat(chunks, MAX_PAGE_BYTES), truncated: true }
}

function concat(chunks: readonly Uint8Array[], length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    const part = chunk.subarray(0, length - offset)
    bytes.set(part, offset)
    offset += part.byteLength
    if (offset >= length) break
  }
  return bytes
}

function decode(bytes: Uint8Array, contentType: string | null): string {
  const charset = contentType?.match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
}
