import { eq, inArray } from 'drizzle-orm'

import { db } from '../../db/client'
import { regulatoryUpdates, type REGULATORY_SOURCES } from '../../db/schema'

/** Persisting Federal Register documents and RSS items as Regulatory Updates, deduped on their keys. */

export type FeedItem = {
  source: (typeof REGULATORY_SOURCES)[number]
  sourceId: string
  dedupeKey: string
  title: string
  url: string
  publishedAt: Date
  /** Abstract or description: what the AI summary and Ad matching read. */
  text: string
}

export type SaveReport = { added: number; duplicates: number }

/**
 * Inserts items not stored yet. A stored item whose URL changed (a public-inspection document that has
 * since been published) takes the new title, URL and date; it still counts as a duplicate.
 */
export async function saveFeedItems(items: FeedItem[]): Promise<SaveReport> {
  const unique = [...new Map(items.map((item) => [item.dedupeKey, item])).values()]
  if (unique.length === 0) return { added: 0, duplicates: 0 }
  const stored = await db
    .select({ id: regulatoryUpdates.id, dedupeKey: regulatoryUpdates.dedupeKey, url: regulatoryUpdates.url })
    .from(regulatoryUpdates)
    .where(
      inArray(
        regulatoryUpdates.dedupeKey,
        unique.map((item) => item.dedupeKey),
      ),
    )
  const storedByKey = new Map(stored.map((row) => [row.dedupeKey, row]))
  const fresh = unique.filter((item) => !storedByKey.has(item.dedupeKey))
  if (fresh.length > 0) {
    await db
      .insert(regulatoryUpdates)
      .values(fresh.map((item) => ({ ...rowFor(item), state: 'fetched' as const })))
      .onConflictDoNothing({ target: regulatoryUpdates.dedupeKey })
  }
  for (const item of unique) {
    const row = storedByKey.get(item.dedupeKey)
    if (row && row.url !== item.url) {
      const { title, url, publishedAt } = rowFor(item)
      await db
        .update(regulatoryUpdates)
        .set({ title, url, publishedAt })
        .where(eq(regulatoryUpdates.id, row.id))
    }
  }
  return { added: fresh.length, duplicates: unique.length - fresh.length }
}

function rowFor(item: FeedItem) {
  return {
    source: item.source,
    sourceId: item.sourceId,
    dedupeKey: item.dedupeKey,
    title: item.title,
    url: item.url,
    publishedAt: item.publishedAt,
    rawText: item.text,
  }
}
