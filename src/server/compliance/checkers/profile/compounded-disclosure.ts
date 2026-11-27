import type { Checker } from '../../types'
import { adTextSources, spanForMissingText } from './ad-text'
import { unknownFacts, type FactRequirement } from './requirements'
import { applyRule, type ProfileRule } from './rules'

export const COMPOUNDED_DISCLOSURE_CHECKER_ID = 'profile.compounded_disclosure'

const RULE: ProfileRule = {
  code: 'FDA-COMPOUNDED-NOT-APPROVED-DISCLOSURE',
  layer: 'regulatory',
  severity: 'S1',
  citation:
    'FD&C Act 502(a) and 503A: an Ad for a compounded drug must disclose that compounded drugs are not FDA-approved',
  sourceUrl: 'https://www.fda.gov/drugs/human-drug-compounding',
}

const DISCLOSURE_CONFIDENCE = 0.95

const NOT_FDA_APPROVED_PATTERNS = [
  /\bnot (?:been )?(?:fda[\s-]?approved|approved by (?:the )?(?:u\.?s\.? )?(?:fda|food and drug administration))/i,
  /\b(?:fda|food and drug administration) does not (?:approve|review)\b/i,
]

export const requiredForCompoundedDisclosure: FactRequirement = (facts) => unknownFacts(facts, ['compounded'])

/** A compounded Brand's Ad must say the product is not FDA-approved, in its own copy or image: S1 Regulatory. */
export const compoundedDisclosureChecker: Checker = {
  id: COMPOUNDED_DISCLOSURE_CHECKER_ID,
  layer: RULE.layer,
  async run(input) {
    const { facts } = input.productProfile
    const missing = requiredForCompoundedDisclosure(facts)
    if (missing.length > 0) return { status: 'skipped', reason: 'product_profile_incomplete', missing }
    if (!facts.compounded || hasDisclosure(adTextSources(input).map((source) => source.text))) {
      return { status: 'ran', findings: [] }
    }
    const rule = applyRule(input, RULE)
    return {
      status: 'ran',
      findings: [
        {
          ruleId: rule.ruleId,
          layer: rule.layer,
          severity: rule.severity,
          confidence: DISCLOSURE_CONFIDENCE,
          span: spanForMissingText(input),
          citation: rule.citation,
          message: 'This compounded product’s Ad does not say it is not FDA-approved.',
        },
      ],
    }
  },
}

function hasDisclosure(texts: readonly string[]): boolean {
  return texts.some((text) => NOT_FDA_APPROVED_PATTERNS.some((pattern) => pattern.test(text)))
}
