import type { Checker, CheckerFindingDraft, CheckInput } from '../../types'
import { adTextSources, escapeForPattern, type TextSource } from './ad-text'
import { unknownFacts, type FactRequirement } from './requirements'
import { applyRule, type AppliedRule, type ProfileRule } from './rules'

export const COMPOUNDED_SAMENESS_CHECKER_ID = 'profile.compounded_sameness'

const RULE: ProfileRule = {
  code: 'compounded_implied_sameness',
  layer: 'regulatory',
  severity: 'S1',
  citation:
    'FD&C Act 502(a): compounded drugs are not FDA-approved; wording that implies a compounded product is the same as an approved brand-name drug is false or misleading',
  sourceUrl: 'https://www.fda.gov/drugs/human-drug-compounding',
}

const SAMENESS_CONFIDENCE = 0.9

/** Brand-name drugs telehealth compounders are most often cited against, besides the Brand's own related drug. */
const KNOWN_BRAND_NAME_DRUGS = ['Ozempic', 'Wegovy', 'Mounjaro', 'Zepbound', 'Rybelsus', 'Saxenda']

/** Wording that implies sameness with an approved drug whatever drug it names. */
const GENERIC_SAMENESS_PATTERNS = [
  /\bsame (?:active )?ingredients? (?:as|in|found in)\b/gi,
  /\bsame (?:medication|medicine|drug|formula|formulation|molecule) as\b/gi,
  /\b(?:identical|equivalent|bioequivalent) to\b/gi,
]

export const requiredForCompoundedSameness: FactRequirement = (facts) => unknownFacts(facts, ['compounded'])

/**
 * A compounded Brand's Ad must not imply it is the same as a brand-name drug: S1 Regulatory. The Destination's
 * page text is covered by the destination page-text checker, which re-runs this checker on it.
 */
export const compoundedSamenessChecker: Checker = {
  id: COMPOUNDED_SAMENESS_CHECKER_ID,
  layer: RULE.layer,
  async run(input) {
    const { facts } = input.productProfile
    const missing = requiredForCompoundedSameness(facts)
    if (missing.length > 0) return { status: 'skipped', reason: 'product_profile_incomplete', missing }
    if (!facts.compounded) return { status: 'ran', findings: [] }
    const rule = applyRule(input, RULE)
    const patterns = samenessPatterns(input)
    const findings = adTextSources(input).flatMap((source) => findingsIn(source, patterns, rule))
    return { status: 'ran', findings }
  },
}

function samenessPatterns(input: CheckInput): RegExp[] {
  const related = input.productProfile.facts.relatedBrandNameDrug?.trim()
  const drugs = related ? [related, ...KNOWN_BRAND_NAME_DRUGS] : KNOWN_BRAND_NAME_DRUGS
  const names = drugs.map(escapeForPattern).join('|')
  return [
    ...GENERIC_SAMENESS_PATTERNS,
    new RegExp(`\\b(?:same as|just like|generic(?: version of)?|compounded|our) (?:${names})\\b`, 'gi'),
  ]
}

function findingsIn(
  source: TextSource,
  patterns: readonly RegExp[],
  rule: AppliedRule,
): CheckerFindingDraft[] {
  const matches = patterns.flatMap((pattern) => [...source.text.matchAll(pattern)])
  return withoutOverlaps(matches).map((match) => findingFor(source, match, rule))
}

function withoutOverlaps(matches: RegExpExecArray[]): RegExpExecArray[] {
  const sorted = [...matches].sort((a, b) => a.index - b.index)
  return sorted.filter((match, i) => {
    const previous = sorted[i - 1]
    return !previous || previous.index + previous[0].length <= match.index
  })
}

function findingFor(source: TextSource, match: RegExpExecArray, rule: AppliedRule): CheckerFindingDraft {
  return {
    ruleId: rule.ruleId,
    layer: rule.layer,
    severity: rule.severity,
    confidence: SAMENESS_CONFIDENCE,
    span: {
      source: source.source,
      field: source.field,
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
    },
    citation: rule.citation,
    message: `"${match[0]}" implies this compounded product is the same as an FDA-approved brand-name drug.`,
  }
}
