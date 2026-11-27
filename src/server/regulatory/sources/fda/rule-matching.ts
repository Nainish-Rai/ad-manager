import { eq } from 'drizzle-orm'

import { db } from '../../../db/client'
import { rulePacks, rules } from '../../../db/schema'
import type { ViolationType } from '../../../domain/violation-types'

/**
 * Which Rules a quoted claim is a Precedent for. A Rule opts in by listing taxonomy keys in
 * `rules.data.violationTypes`, or matches when one of its lexicon phrases (any string array under a key such as
 * `phrases`, `patterns` or `terms` in `rules.data`) appears in the quote.
 */

const PHRASE_KEY = /phrase|pattern|term|lexicon|keyword/i
/** Phrases shorter than this ("FDA") match too much to link on. */
const MIN_PHRASE_CHARS = 4

export type RuleMatcher = { ruleId: string; violationTypes: ReadonlySet<string>; phrases: RegExp[] }

export async function getRuleMatchers(): Promise<RuleMatcher[]> {
  const rows = await db
    .select({ id: rules.id, data: rules.data })
    .from(rules)
    .innerJoin(rulePacks, eq(rules.rulePackId, rulePacks.id))
    .where(eq(rulePacks.active, true))
  return rows.map((row) => ({
    ruleId: row.id,
    violationTypes: new Set(stringsAt(row.data.violationTypes)),
    phrases: collectPhrases(row.data).map(toPattern),
  }))
}

export function matchRules(matchers: RuleMatcher[], quote: string, violationType: ViolationType): string[] {
  return matchers
    .filter(
      (matcher) =>
        matcher.violationTypes.has(violationType) || matcher.phrases.some((phrase) => phrase.test(quote)),
    )
    .map((matcher) => matcher.ruleId)
}

function collectPhrases(data: unknown): string[] {
  if (!data || typeof data !== 'object') return []
  return Object.entries(data).flatMap(([key, value]) => {
    if (PHRASE_KEY.test(key)) return stringsAt(value).filter((phrase) => phrase.length >= MIN_PHRASE_CHARS)
    return Array.isArray(value) ? value.flatMap(collectPhrases) : collectPhrases(value)
  })
}

function stringsAt(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** Lexicon entries may be regular expressions; one that does not compile is matched literally. */
function toPattern(phrase: string): RegExp {
  try {
    return new RegExp(phrase, 'i')
  } catch {
    return new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  }
}
