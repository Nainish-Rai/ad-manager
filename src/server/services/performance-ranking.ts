import { GOOGLE_MAX_DESCRIPTIONS, type AdFields, type Channel } from './ads-fields'

/**
 * Best-practice heuristics that order a Brief's Variants before any performance data exists (#22, story 67).
 * Pure: a Variant's copy and Check outcome in, a score and the signals behind it out.
 */

export type RankingSignal =
  | 'no_open_findings'
  | 'findings_remain'
  | 'short_headline'
  | 'short_primary_text'
  | 'has_description'
  | 'full_headline_set'
  | 'all_descriptions'
  | 'distinct_headlines'
  | 'repeated_headlines'
  | 'specific_number'
  | 'speaks_to_reader'
  | 'clear_call_to_action'
  | 'asks_question'

/** What each signal adds to or takes from a Variant's score. Compliance outweighs any copy signal. */
export const SIGNAL_WEIGHTS: Record<RankingSignal, number> = {
  no_open_findings: 3,
  findings_remain: -3,
  short_headline: 1,
  short_primary_text: 1,
  has_description: 1,
  full_headline_set: 2,
  all_descriptions: 1,
  distinct_headlines: 1,
  repeated_headlines: -1,
  specific_number: 1,
  speaks_to_reader: 1,
  clear_call_to_action: 1,
  asks_question: 1,
}

/** Meta shows about this many headline characters on mobile before truncating. */
export const META_HEADLINE_SHOWN_IN_FULL = 27
/** Primary text this short reads at a glance, above "See more". */
export const META_PRIMARY_TEXT_GLANCE = 90
/** Google recommends at least this many headlines for strong responsive search ads. */
export const GOOGLE_FULL_HEADLINE_SET = 10

const CALL_TO_ACTION = /\b(start|get|book|talk|see|learn|find|try|check|join|schedule|ask|discover)\b/i
const READER = /\b(you|your|you're)\b/i

export type VariantCopy = {
  channel: Channel
  fields: AdFields
  /** Whether the Variant's last Check left Findings open. */
  outcome: 'done' | 'done_with_findings'
}

export type HeuristicRank = { score: number; signals: RankingSignal[] }

export function rankByHeuristics(copy: VariantCopy): HeuristicRank {
  const signals = [complianceSignal(copy.outcome), ...channelSignals(copy), ...copySignals(copy.fields)]
  return { score: signals.reduce((sum, signal) => sum + SIGNAL_WEIGHTS[signal], 0), signals }
}

function complianceSignal(outcome: VariantCopy['outcome']): RankingSignal {
  switch (outcome) {
    case 'done':
      return 'no_open_findings'
    case 'done_with_findings':
      return 'findings_remain'
  }
}

function channelSignals({ channel, fields }: VariantCopy): RankingSignal[] {
  switch (channel) {
    case 'meta':
      return [
        ...when((fields.headline ?? '').length <= META_HEADLINE_SHOWN_IN_FULL, 'short_headline'),
        ...when((fields.primaryText ?? '').length <= META_PRIMARY_TEXT_GLANCE, 'short_primary_text'),
        ...when(Boolean(fields.description), 'has_description'),
      ]
    case 'google_search': {
      const headlines = numberedValues(fields, 'headline')
      const distinct = new Set(headlines.map((headline) => headline.toLowerCase())).size === headlines.length
      return [
        ...when(headlines.length >= GOOGLE_FULL_HEADLINE_SET, 'full_headline_set'),
        ...when(numberedValues(fields, 'description').length >= GOOGLE_MAX_DESCRIPTIONS, 'all_descriptions'),
        distinct ? 'distinct_headlines' : 'repeated_headlines',
      ]
    }
  }
}

function copySignals(fields: AdFields): RankingSignal[] {
  const text = Object.values(fields).join(' ')
  return [
    ...when(/\d/.test(text), 'specific_number'),
    ...when(READER.test(text), 'speaks_to_reader'),
    ...when(CALL_TO_ACTION.test(text), 'clear_call_to_action'),
    ...when(text.includes('?'), 'asks_question'),
  ]
}

function numberedValues(fields: AdFields, key: string): string[] {
  return Object.entries(fields)
    .filter(([name, value]) => new RegExp(`^${key}\\d+$`).test(name) && value.trim())
    .map(([, value]) => value.trim())
}

function when(condition: boolean, signal: RankingSignal): RankingSignal[] {
  return condition ? [signal] : []
}
