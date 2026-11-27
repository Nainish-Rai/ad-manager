import { z } from 'zod'

import { err, ok, type Result } from '../../domain/result'
import { feedUrl, getFeed, saveFeedValidators } from './http'
import { saveFeedItems, type FeedItem } from './store'
import type { FeedOutcome } from './types'

/** FDA and FTC RSS feeds: parse RSS 2.0 items, keep the recent ones, dedupe on the normalized guid. */

/** Feeds carry weeks of items; older ones were either ingested already or predate the Radar. */
const RSS_LOOKBACK_DAYS = 14
const DAY_MS = 86_400_000

export type RssFeed = {
  key: string
  source: 'fda_rss' | 'ftc_rss'
  label: string
  url: string
}

const rssItem = z.object({
  title: z.string().trim().min(1),
  link: z.url(),
  guid: z.string().trim(),
  description: z.string(),
  publishedAt: z.date().refine((date) => !Number.isNaN(date.getTime())),
})

export async function ingestRssFeed(feed: RssFeed, now: Date): Promise<FeedOutcome> {
  const url = feedUrl(feed.key, feed.url)
  const response = await getFeed(url)
  if (!response.ok) return response
  if (response.value.status === 'not_modified') {
    return ok({ listed: 0, added: 0, duplicates: 0, failed: 0, notModified: true })
  }
  const parsed = parseRss(response.value.body)
  if (!parsed.ok) return parsed
  const since = new Date(now.getTime() - RSS_LOOKBACK_DAYS * DAY_MS)
  const recent = parsed.value.items.filter((item) => item.publishedAt >= since)
  const saved = await saveFeedItems(recent.map((item) => toFeedItem(feed, item)))
  await saveFeedValidators(url, response.value.validators)
  return ok({ listed: recent.length, ...saved, failed: parsed.value.failed, notModified: false })
}

type RssItem = z.infer<typeof rssItem>

/** Items that miss a field are counted, not dropped silently; a feed with no channel changed its format. */
function parseRss(xml: string): Result<{ items: RssItem[]; failed: number }, 'source_format_changed'> {
  if (!/<rss[\s>]/i.test(xml) || !/<channel[\s>]/i.test(xml)) return err('source_format_changed')
  const blocks = [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)].map((match) => match[1]!)
  const items = blocks.map((block) =>
    rssItem.safeParse({
      title: tagText(block, 'title'),
      link: tagText(block, 'link').replace(/^http:\/\//, 'https://'),
      guid: tagText(block, 'guid') || tagText(block, 'link'),
      description: plainText(tagText(block, 'description')),
      publishedAt: new Date(tagText(block, 'pubDate') || tagText(block, 'dc:date')),
    }),
  )
  const valid = items.flatMap((item) => (item.success ? [item.data] : []))
  if (blocks.length > 0 && valid.length === 0) return err('source_format_changed')
  return ok({ items: valid, failed: blocks.length - valid.length })
}

function toFeedItem(feed: RssFeed, item: RssItem): FeedItem {
  const guid = normalizeGuid(item.guid)
  return {
    source: feed.source,
    sourceId: guid,
    dedupeKey: `${feed.source}:${guid}`,
    title: item.title,
    url: item.link,
    publishedAt: item.publishedAt,
    text: item.description || item.title,
  }
}

/** The same release appears in several FDA feeds, with http or https, `www.` or not, and tracking queries. */
export function normalizeGuid(guid: string): string {
  return guid
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
}

function tagText(block: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(block)
  return match ? decodeEntities(unwrapCdata(match[1]!)).trim() : ''
}

function unwrapCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
}

function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X'))
      return String.fromCodePoint(parseInt(code.slice(2), 16))
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10))
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity
  })
}
