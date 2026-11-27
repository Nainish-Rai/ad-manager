import type { Authority, CheckInput, CheckRule, FindingSpan } from '../types'
import { ruleDataSchema, WORDING_RULE_CHECK, type ParsedRuleData } from './rule-data'

/**
 * What the wording checkers (lexicon and LLM judge) share: the text a Check reads, the Rules that apply to
 * this Ad, and how a pattern match becomes a span.
 */

export type TextSegment = { source: FindingSpan['source']; field: string; label: string; text: string }

export type WordingRule = { rule: CheckRule; data: ParsedRuleData }

type Channel = CheckInput['adVersion']['channel']

/** Platform Rule Packs apply only to their own channel; regulatory ones apply everywhere. */
const CHANNELS_FOR: Record<Authority, readonly Channel[]> = {
  fda: ['meta', 'google_search'],
  ftc: ['meta', 'google_search'],
  meta: ['meta'],
  google: ['google_search'],
}

/**
 * The Ad's own text: its fields and the image text. The Destination's text is not read here; the destination
 * page-text checker runs these checkers again on it, so a page Finding is never reported twice.
 */
export function textSegmentsOf(input: CheckInput): TextSegment[] {
  const segments: TextSegment[] = Object.entries(input.adVersion.fields).map(([field, text]) => ({
    source: 'ad_field',
    field,
    label: `ad.${field}`,
    text,
  }))
  if (input.adVersion.imageText.status === 'read') {
    segments.push({
      source: 'image_text',
      field: 'image',
      label: 'image_text',
      text: input.adVersion.imageText.text,
    })
  }
  return segments.filter((segment) => segment.text.trim().length > 0)
}

/** The wording Rules that apply to this Ad: right channel, not waived by certification or a disclosure. */
export function wordingRulesFor(input: CheckInput, segments: readonly TextSegment[]): WordingRule[] {
  const allText = segments.map((segment) => segment.text).join('\n')
  return input.rules
    .filter((rule) => rule.data.check === WORDING_RULE_CHECK)
    .filter((rule) => CHANNELS_FOR[rule.authority].includes(input.adVersion.channel))
    .map((rule) => ({ rule, data: parseRuleData(rule) }))
    .filter(({ data }) => !(data.unlessCertified && isCertified(input)))
    .filter(({ data }) => !data.unlessPresent.some((pattern) => patternOf(pattern).test(allText)))
}

/** Invalid Rule data is a bug in a Rule Pack; the engine records the checker as failed. */
function parseRuleData(rule: CheckRule): ParsedRuleData {
  const parsed = ruleDataSchema.safeParse(rule.data)
  if (!parsed.success) throw new Error(`Rule ${rule.code} has invalid data: ${parsed.error.message}`)
  return parsed.data
}

function isCertified(input: CheckInput): boolean {
  return input.productProfile.facts.certificationStatus === 'certified'
}

export function patternOf(source: string): RegExp {
  return new RegExp(source, 'giu')
}

/** One lexicon hit, before it becomes a Finding. */
export type LexiconMatch = { wordingRule: WordingRule; span: FindingSpan; confidence: number }

export function lexiconMatches(
  wordingRules: readonly WordingRule[],
  segments: readonly TextSegment[],
): LexiconMatch[] {
  return wordingRules.flatMap((wordingRule) =>
    wordingRule.data.lexicon.flatMap((entry) =>
      segments.flatMap((segment) =>
        matchesIn(segment, entry.pattern).map((span) => ({
          wordingRule,
          span,
          confidence: entry.confidence,
        })),
      ),
    ),
  )
}

function matchesIn(segment: TextSegment, pattern: string): FindingSpan[] {
  return [...segment.text.matchAll(patternOf(pattern))]
    .filter((match) => match[0].length > 0)
    .map((match) => spanAt(segment, match.index, match[0].length))
}

export function spanAt(segment: TextSegment, start: number, length: number): FindingSpan {
  const end = start + length
  return { source: segment.source, field: segment.field, start, end, text: segment.text.slice(start, end) }
}

/** The citation a Finding carries: the Rule's source text and where it comes from. */
export function citationOf(rule: CheckRule): string {
  return `${rule.citation.sourceText} (${rule.citation.sourceUrl}, effective ${rule.citation.effectiveDate})`
}
