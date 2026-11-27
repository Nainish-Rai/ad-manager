import { and, eq, inArray, isNull } from 'drizzle-orm'

import { db } from '../../../db/client'
import { precedents, regulatoryUpdates } from '../../../db/schema'
import type { RegulatoryUpdateState } from '../../../domain/states'
import type { ViolationType } from '../../../domain/violation-types'
import type { ExtractedLetter } from './extraction'
import type { FdaSource, LetterListing } from './letters'
import { getRuleMatchers, matchRules, type RuleMatcher } from './rule-matching'

/** Persisting letters as Regulatory Updates and their quoted claims as Precedents. */

export type StoredLetter = { id: string; state: RegulatoryUpdateState; rawText: string | null }

/** States a new run picks up again: text not yet extracted, or a page that failed to parse last time. */
export const RETRIED_STATES: readonly RegulatoryUpdateState[] = ['fetched', 'parse_failed']

const PRECEDENT_KIND = {
  fda_warning_letters: 'warning_letter',
  opdp_untitled_letters: 'untitled_letter',
} as const satisfies Record<FdaSource, string>

export async function getStoredLetter(dedupeKey: string): Promise<StoredLetter | undefined> {
  const rows = await db
    .select({ id: regulatoryUpdates.id, state: regulatoryUpdates.state, rawText: regulatoryUpdates.rawText })
    .from(regulatoryUpdates)
    .where(eq(regulatoryUpdates.dedupeKey, dedupeKey))
  return rows[0]
}

export async function saveFetchedLetter(letter: LetterListing, rawText: string): Promise<string> {
  return upsertLetter(letter, { rawText, state: 'fetched', failure: null })
}

export async function saveUnparseableLetter(
  letter: LetterListing,
  failure: 'parse_failed' | 'no_extractable_text',
): Promise<string> {
  return upsertLetter(letter, { rawText: null, state: 'parse_failed', failure })
}

export async function markExtractionFailed(regulatoryUpdateId: string): Promise<void> {
  await db
    .update(regulatoryUpdates)
    .set({ failure: 'extraction_failed' })
    .where(eq(regulatoryUpdates.id, regulatoryUpdateId))
}

/** Replaces any Precedents from an earlier attempt, so re-extracting a letter never duplicates them. */
export async function saveExtractedLetter(
  regulatoryUpdateId: string,
  letter: LetterListing,
  extraction: ExtractedLetter,
): Promise<number> {
  const matchers = await getRuleMatchers()
  const rows = extraction.quotedClaims.flatMap((claim) =>
    claim.violationTypes.flatMap((violationType) =>
      linkedRuleIds(matchers, claim.text, violationType).map((ruleId) => ({
        ruleId,
        regulatoryUpdateId,
        kind: PRECEDENT_KIND[letter.source],
        company: letter.company,
        issuedOn: letter.issuedOn,
        url: letter.url,
        quotedText: claim.text,
        violationType,
        product: extraction.product,
        citedRegulation: extraction.citedRegulation,
      })),
    ),
  )
  await db.transaction(async (tx) => {
    await tx.delete(precedents).where(eq(precedents.regulatoryUpdateId, regulatoryUpdateId))
    if (rows.length > 0) await tx.insert(precedents).values(rows)
    await tx
      .update(regulatoryUpdates)
      .set({ state: 'extracted', failure: null, summary: extraction.summary })
      .where(eq(regulatoryUpdates.id, regulatoryUpdateId))
  })
  return rows.length
}

/**
 * Links Precedents stored before their Rules existed (Rules are seeded separately). One Precedent matching
 * several Rules is copied once per extra Rule. Returns how many Precedents gained a Rule.
 */
export async function linkUnlinkedPrecedents(): Promise<number> {
  const matchers = await getRuleMatchers()
  if (matchers.length === 0) return 0
  const unlinked = await db
    .select()
    .from(precedents)
    .where(and(isNull(precedents.ruleId), inArray(precedents.kind, Object.values(PRECEDENT_KIND))))
  let linked = 0
  for (const precedent of unlinked) {
    if (!precedent.violationType) continue
    const [first, ...others] = matchRules(matchers, precedent.quotedText, precedent.violationType)
    if (!first) continue
    const { id, createdAt, ...copy } = precedent
    await db.transaction(async (tx) => {
      await tx.update(precedents).set({ ruleId: first }).where(eq(precedents.id, id))
      if (others.length > 0) await tx.insert(precedents).values(others.map((ruleId) => ({ ...copy, ruleId })))
    })
    linked += 1
  }
  return linked
}

/** No matching Rule yet still stores the Precedent, with its violation type, so it links once Rules exist. */
function linkedRuleIds(
  matchers: RuleMatcher[],
  quote: string,
  violationType: ViolationType,
): (string | null)[] {
  const ruleIds = matchRules(matchers, quote, violationType)
  return ruleIds.length > 0 ? ruleIds : [null]
}

async function upsertLetter(
  letter: LetterListing,
  fields: Pick<typeof regulatoryUpdates.$inferInsert, 'rawText' | 'state' | 'failure'>,
): Promise<string> {
  const rows = await db
    .insert(regulatoryUpdates)
    .values({
      source: letter.source,
      sourceId: letter.sourceId,
      dedupeKey: letter.dedupeKey,
      title: letter.title,
      url: letter.url,
      publishedAt: letter.publishedAt,
      ...fields,
    })
    .onConflictDoUpdate({ target: regulatoryUpdates.dedupeKey, set: fields })
    .returning({ id: regulatoryUpdates.id })
  return rows[0]!.id
}
