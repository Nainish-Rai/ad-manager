import { desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../db/client'
import { precedents, regulatoryUpdates } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor, Operator, SystemActor } from '../domain/roles'
import type { RegulatoryUpdateState } from '../domain/states'
import type { ViolationType } from '../domain/violation-types'
import {
  DEFAULT_LETTER_LIMIT,
  ingestFdaSource,
  linkPrecedentsToRules,
  type IngestFdaReason,
  type IngestReport,
} from '../regulatory/sources/fda'

/** FDA letter scraper and Precedents (#7, #1 story 31). */

export type { IngestReport, LetterOutcome, LetterReport } from '../regulatory/sources/fda'

export type PrecedentsReason = CommonReason | IngestFdaReason

const FDA_SOURCES = ['fda_warning_letters', 'opdp_untitled_letters'] as const
const MAX_LETTER_LIMIT = 100
/** The letters list on the operator page shows the newest this many. */
const LETTERS_SHOWN = 200

export type PrecedentView = {
  id: string
  ruleId: string | null
  kind: 'warning_letter' | 'untitled_letter' | 'ftc_action'
  company: string
  issuedOn: string
  url: string
  quotedText: string
  violationType: ViolationType | null
  product: string | null
}

export type FdaLetterView = {
  id: string
  source: (typeof FDA_SOURCES)[number]
  title: string
  url: string
  publishedAt: Date
  state: RegulatoryUpdateState
  failure: 'parse_failed' | 'no_extractable_text' | 'extraction_failed' | null
  summary: string | null
  precedents: PrecedentView[]
}

export const scrapeFdaLettersInput = z.object({
  source: z.enum(FDA_SOURCES),
  limit: z.coerce.number().int().min(1).max(MAX_LETTER_LIMIT).default(DEFAULT_LETTER_LIMIT),
  since: z.coerce.date().optional(),
})
/** Re-running is safe: letters already extracted are skipped by their source id. */
export async function scrapeFdaLetters(
  actor: Operator | SystemActor,
  input: z.input<typeof scrapeFdaLettersInput>,
): Promise<Result<IngestReport, PrecedentsReason>> {
  const parsed = scrapeFdaLettersInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  return ingestFdaSource(parsed.data.source, { limit: parsed.data.limit, since: parsed.data.since })
}

export async function linkPrecedents(
  actor: Operator | SystemActor,
): Promise<Result<{ linked: number }, PrecedentsReason>> {
  return ok({ linked: await linkPrecedentsToRules() })
}

/** Precedents a Finding on this Rule can show as cards, newest letter first. */
export const getPrecedentsForRuleInput = z.object({ ruleId: z.string() })
export async function getPrecedentsForRule(
  actor: Actor,
  input: z.infer<typeof getPrecedentsForRuleInput>,
): Promise<PrecedentView[]> {
  const rows = await db
    .select(precedentColumns)
    .from(precedents)
    .where(eq(precedents.ruleId, input.ruleId))
    .orderBy(desc(precedents.issuedOn))
  return uniqueQuotes(rows)
}

export async function getFdaLetters(operator: Operator): Promise<FdaLetterView[]> {
  const letters = await db
    .select({
      id: regulatoryUpdates.id,
      source: regulatoryUpdates.source,
      title: regulatoryUpdates.title,
      url: regulatoryUpdates.url,
      publishedAt: regulatoryUpdates.publishedAt,
      state: regulatoryUpdates.state,
      failure: regulatoryUpdates.failure,
      summary: regulatoryUpdates.summary,
    })
    .from(regulatoryUpdates)
    .where(inArray(regulatoryUpdates.source, [...FDA_SOURCES]))
    .orderBy(desc(regulatoryUpdates.publishedAt))
    .limit(LETTERS_SHOWN)
  const letterPrecedents = await db
    .select({ ...precedentColumns, regulatoryUpdateId: precedents.regulatoryUpdateId })
    .from(precedents)
    .where(
      inArray(
        precedents.regulatoryUpdateId,
        letters.map((letter) => letter.id),
      ),
    )
  return letters.map((letter) => ({
    ...letter,
    source: letter.source as FdaLetterView['source'],
    precedents: uniqueQuotes(
      letterPrecedents.filter((precedent) => precedent.regulatoryUpdateId === letter.id),
    ),
  }))
}

const precedentColumns = {
  id: precedents.id,
  ruleId: precedents.ruleId,
  kind: precedents.kind,
  company: precedents.company,
  issuedOn: precedents.issuedOn,
  url: precedents.url,
  quotedText: precedents.quotedText,
  violationType: precedents.violationType,
  product: precedents.product,
}

/** A quote with several violation types or Rules is stored once per pair; a list shows it once. */
function uniqueQuotes(rows: PrecedentView[]): PrecedentView[] {
  return [...new Map(rows.map((row) => [row.quotedText, row])).values()]
}
