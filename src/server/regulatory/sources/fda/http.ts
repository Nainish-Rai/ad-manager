import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { err, ok, type Result } from '../../../domain/result'

/** Polite access to fda.gov: identified User-Agent, timeouts, a few retries and a raw-page cache for letters. */

export const FDA_ORIGIN = 'https://www.fda.gov'
export const USER_AGENT = 'ad-manager-regulatory-ingest/0.1 (+https://github.com/Nainish-Rai/ad-manager)'
const REQUEST_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3
const RETRY_BACKOFF_MS = 1_500
const APOLOGY_SNIFF_BYTES = 2_048
/** Letters never change once posted, so their raw pages are cached here (gitignored). */
const CACHE_DIR = path.join(process.cwd(), 'data/fda-cache')

export type FetchReason = 'source_unreachable'

/** A listing that must be fresh on every run: never cached. */
export async function getFreshText(url: string): Promise<Result<string, FetchReason>> {
  const response = await getWithRetries(url)
  if (!response.ok) return response
  return ok(new TextDecoder().decode(response.value))
}

/** A letter page or PDF, served from the cache when an earlier run already fetched it. */
export async function getCachedBytes(url: string): Promise<Result<Uint8Array, FetchReason>> {
  const file = path.join(CACHE_DIR, createHash('sha256').update(url).digest('hex'))
  const cached = await readCache(file)
  // An empty file is a write that was interrupted, never a letter.
  if (cached && cached.length > 0) return ok(cached)
  const response = await getWithRetries(url)
  if (!response.ok) return response
  await mkdir(CACHE_DIR, { recursive: true })
  await writeFile(file, response.value)
  return ok(response.value)
}

async function readCache(file: string): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(file))
  } catch {
    return undefined
  }
}

async function getWithRetries(url: string): Promise<Result<Uint8Array, FetchReason>> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const outcome = await getOnce(url)
    if (outcome.status === 'ok') return ok(outcome.body)
    if (outcome.status === 'permanent' || attempt === MAX_ATTEMPTS) break
    await wait(RETRY_BACKOFF_MS * attempt)
  }
  return err('source_unreachable')
}

type Attempt = { status: 'ok'; body: Uint8Array } | { status: 'retryable' } | { status: 'permanent' }

async function getOnce(url: string): Promise<Attempt> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) return statusAttempt(response.status)
    const body = new Uint8Array(await response.arrayBuffer())
    // Retrying a throttled client only extends the block, so the apology page ends this request at once.
    return isApologyPage(body) ? { status: 'permanent' } : { status: 'ok', body }
  } catch {
    return { status: 'retryable' }
  }
}

/** fda.gov answers too many requests with a 200 "FDA Apology" page that redirects by script. */
export function isApologyPage(body: Uint8Array): boolean {
  const head = new TextDecoder().decode(body.subarray(0, APOLOGY_SNIFF_BYTES))
  return head.includes('<title>FDA Apology</title>') || head.includes('/apology_objects/')
}

function statusAttempt(status: number): Attempt {
  return { status: status === 429 || status >= 500 ? 'retryable' : 'permanent' }
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
