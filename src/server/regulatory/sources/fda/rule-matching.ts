import { and, eq, inArray } from 'drizzle-orm'

import { db } from '../../../db/client'
import { rulePacks, rules } from '../../../db/schema'
import type { ViolationType } from '../../../domain/violation-types'
import { ensureSeedRulePacks } from '../../../rules'

/**
 * Which Rules a quoted claim is a Precedent for. A Rule matches when FDA labeled the claim with a violation
 * type mapped to the Rule's code, when the Rule opts in by listing the type in `rules.data.violationTypes`, or
 * when one of its lexicon patterns (`data.lexicon[].pattern`, or any phrase or pattern string in `data`)
 * matches the quote. Only Regulatory Rules: an FDA letter is not a precedent for a platform policy.
 */

const PRECEDENT_AUTHORITIES = ['fda', 'ftc'] as const
const PHRASE_KEY = /phrase|pattern|term|lexicon|keyword/i
/** Phrases shorter than this ("FDA") match too much to link on. */
const MIN_PHRASE_CHARS = 4

/** Seeded Rule codes (#4) each violation type is a Precedent for, before any lexicon match. */
const RULE_CODES_BY_VIOLATION_TYPE: Record<ViolationType, readonly string[]> = {
  compounded_sameness: ['FDA-COMPOUNDED-SAMENESS'],
  misleading_superiority: ['FTC-SUPERIORITY'],
  deceptive_endorsement: ['FTC-TESTIMONIAL-TYPICAL-RESULTS'],
  health_data_sharing: ['FTC-HEALTH-DATA-TRACKING-PIXEL'],
  risk_omission_or_minimization: [],
  unsubstantiated_efficacy: [],
  off_label: [],
  obscured_compounder: [],
  ftc_unsubstantiated_claim: [],
}

export type RuleMatcher = { ruleId: string; violationTypes: ReadonlySet<string>; phrases: RegExp[] }

export async function getRuleMatchers(): Promise<RuleMatcher[]> {
  await ensureSeedRulePacks()
  const rows = await db
    .select({ id: rules.id, code: rules.code, data: rules.data })
    .from(rules)
    .innerJoin(rulePacks, eq(rules.rulePackId, rulePacks.id))
    .where(and(eq(rulePacks.active, true), inArray(rulePacks.authority, [...PRECEDENT_AUTHORITIES])))
  return rows.map((row) => ({
    ruleId: row.id,
    violationTypes: new Set([...stringsAt(row.data.violationTypes), ...violationTypesForCode(row.code)]),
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

function violationTypesForCode(code: string): ViolationType[] {
  return (Object.keys(RULE_CODES_BY_VIOLATION_TYPE) as ViolationType[]).filter((type) =>
    RULE_CODES_BY_VIOLATION_TYPE[type].includes(code),
  )
}

/** Strings under a phrase-like key, at any depth: `lexicon: [{ pattern }]`, `phrases: ['…']`. */
function collectPhrases(data: unknown, underPhraseKey = false): string[] {
  if (typeof data === 'string') return underPhraseKey && data.length >= MIN_PHRASE_CHARS ? [data] : []
  if (Array.isArray(data)) return data.flatMap((item) => collectPhrases(item, underPhraseKey))
  if (!data || typeof data !== 'object') return []
  return Object.entries(data).flatMap(([key, value]) => collectPhrases(value, PHRASE_KEY.test(key)))
}

function stringsAt(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** Lexicon entries are regular expressions; one that does not compile is matched literally. */
function toPattern(phrase: string): RegExp {
  try {
    return new RegExp(phrase, 'i')
  } catch {
    return new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  }
}
