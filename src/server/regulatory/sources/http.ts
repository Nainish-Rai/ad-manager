import { eq } from 'drizzle-orm'

import { db } from '../../db/client'
import { regulatoryFeedValidators } from '../../db/schema'
import { err, ok, type Result } from '../../domain/result'
import { isApologyPage, USER_AGENT, wait, type FetchReason } from './fda/http'

/**
 * Feed access for the Federal Register and RSS sources: conditional GET with the validators of the last
 * successful read, timeouts, a few retries, and fda.gov's 200 "FDA Apology" page treated as unreachable.
 */

const REQUEST_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3
const RETRY_BACKOFF_MS = 1_500
/** `REGULATORY_SOURCE_URL_OVERRIDES="ftc_rss_consumer_protection=http://127.0.0.1:9/"` points a feed elsewhere. */
const OVERRIDES_ENV = 'REGULATORY_SOURCE_URL_OVERRIDES'

export type FeedValidators = { etag: string | null; lastModified: string | null }

export type FeedResponse =
  { status: 'not_modified' } | { status: 'fetched'; body: string; validators: FeedValidators }

/**
 * GET `url`, sending the validators saved for it. Callers save the returned validators with
 * `saveFeedValidators` only after storing the items, so a run that stops halfway re-reads the feed.
 */
export async function getFeed(url: string): Promise<Result<FeedResponse, FetchReason>> {
  const saved = await getFeedValidators(url)
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const outcome = await getOnce(url, saved)
    switch (outcome.status) {
      case 'not_modified':
        return ok({ status: 'not_modified' })
      case 'ok':
        return ok({ status: 'fetched', body: outcome.body, validators: outcome.validators })
      case 'permanent':
        return err('source_unreachable')
      case 'retryable':
        if (attempt < MAX_ATTEMPTS) await wait(RETRY_BACKOFF_MS * attempt)
    }
  }
  return err('source_unreachable')
}

export async function saveFeedValidators(url: string, validators: FeedValidators): Promise<void> {
  const row = { url, ...validators, checkedAt: new Date() }
  await db
    .insert(regulatoryFeedValidators)
    .values(row)
    .onConflictDoUpdate({ target: regulatoryFeedValidators.url, set: row })
}

/** The feed's configured URL, unless the environment overrides it (used to prove a failing source). */
export function feedUrl(feed: string, url: string): string {
  const overrides = (process.env[OVERRIDES_ENV] ?? '').split(',')
  for (const entry of overrides) {
    const separator = entry.indexOf('=')
    if (separator > 0 && entry.slice(0, separator).trim() === feed) return entry.slice(separator + 1).trim()
  }
  return url
}

async function getFeedValidators(url: string): Promise<FeedValidators | undefined> {
  const rows = await db
    .select({ etag: regulatoryFeedValidators.etag, lastModified: regulatoryFeedValidators.lastModified })
    .from(regulatoryFeedValidators)
    .where(eq(regulatoryFeedValidators.url, url))
  return rows[0]
}

type Attempt =
  | { status: 'ok'; body: string; validators: FeedValidators }
  | { status: 'not_modified' }
  | { status: 'retryable' }
  | { status: 'permanent' }

async function getOnce(url: string, saved: FeedValidators | undefined): Promise<Attempt> {
  try {
    const response = await fetch(url, {
      headers: conditionalHeaders(saved),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (response.status === 304) return { status: 'not_modified' }
    if (!response.ok)
      return { status: response.status === 429 || response.status >= 500 ? 'retryable' : 'permanent' }
    const body = new Uint8Array(await response.arrayBuffer())
    // A throttled client only extends the block by retrying, so the apology page ends this feed at once.
    if (isApologyPage(body)) return { status: 'permanent' }
    return {
      status: 'ok',
      body: new TextDecoder().decode(body),
      validators: { etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified') },
    }
  } catch {
    return { status: 'retryable' }
  }
}

function conditionalHeaders(saved: FeedValidators | undefined): Record<string, string> {
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT, Accept: '*/*' }
  if (saved?.etag) headers['If-None-Match'] = saved.etag
  if (saved?.lastModified) headers['If-Modified-Since'] = saved.lastModified
  return headers
}
