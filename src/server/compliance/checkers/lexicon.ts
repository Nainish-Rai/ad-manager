import type { Checker, CheckerFindingDraft } from '../types'
import { citationOf, lexiconMatches, textSegmentsOf, wordingRulesFor, type LexiconMatch } from './wording'

/**
 * Deterministic wording check: every lexicon pattern of every Rule that applies, over the Ad's fields, image
 * text and Destination. Weak patterns report below the confidence threshold, so they show as S4 until the
 * LLM judge confirms them.
 */
export const lexiconChecker: Checker = {
  id: 'lexicon',
  layer: 'regulatory',
  async run(input) {
    const segments = textSegmentsOf(input)
    const matches = lexiconMatches(wordingRulesFor(input, segments), segments)
    return { status: 'ran', findings: matches.map(findingFor) }
  },
}

function findingFor({ wordingRule: { rule }, span, confidence }: LexiconMatch): CheckerFindingDraft {
  return {
    ruleId: rule.id,
    layer: rule.layer,
    severity: rule.severity,
    confidence,
    span,
    citation: citationOf(rule),
    message: `${rule.title}: “${span.text}”`,
  }
}
