import type { Checker, CheckInput } from '../../types'
import { spanForMissingText } from './ad-text'
import { unknownFacts, type FactRequirement } from './requirements'
import { applyRule, type ProfileRule } from './rules'

export const PRESCRIPTION_CERTIFICATION_CHECKER_ID = 'profile.prescription_certification'

const RULES: Record<CheckInput['adVersion']['channel'], ProfileRule> = {
  meta: {
    code: 'META-PRESCRIPTION-CERTIFICATION',
    layer: 'platform',
    severity: 'S1',
    citation:
      'Meta Advertising Standards: prescription drug ads need LegitScript certification and Meta approval',
    sourceUrl:
      'https://transparency.meta.com/policies/ad-standards/restricted-goods-services/drugs-pharmaceuticals',
  },
  google_search: {
    code: 'GOOGLE-PRESCRIPTION-CERTIFICATION',
    layer: 'platform',
    severity: 'S1',
    citation:
      'Google Ads Healthcare and medicines policy: online pharmacies and prescription drug ads need Google certification (LegitScript)',
    sourceUrl: 'https://support.google.com/adspolicy/answer/176031',
  },
}

const CERTIFICATION_CONFIDENCE = 1

/** Certification only matters once the product is known to be prescription. */
export const requiredForPrescriptionCertification: FactRequirement = (facts) => {
  const prescription = unknownFacts(facts, ['prescription'])
  if (prescription.length > 0 || !facts.prescription) return prescription
  return unknownFacts(facts, ['certificationStatus'])
}

/** A prescription Brand's Ad without certification on file gets the account banned: S1 Platform. */
export const prescriptionCertificationChecker: Checker = {
  id: PRESCRIPTION_CERTIFICATION_CHECKER_ID,
  layer: 'platform',
  async run(input) {
    const { facts } = input.productProfile
    const missing = requiredForPrescriptionCertification(facts)
    if (missing.length > 0) return { status: 'skipped', reason: 'product_profile_incomplete', missing }
    if (!facts.prescription || facts.certificationStatus === 'certified')
      return { status: 'ran', findings: [] }
    const rule = applyRule(input, RULES[input.adVersion.channel])
    const status = facts.certificationStatus === 'pending' ? 'is still pending' : 'is not on file'
    return {
      status: 'ran',
      findings: [
        {
          ruleId: rule.ruleId,
          layer: rule.layer,
          severity: rule.severity,
          confidence: CERTIFICATION_CONFIDENCE,
          span: spanForMissingText(input),
          citation: rule.citation,
          message: `This is a prescription product and its certification ${status}.`,
        },
      ],
    }
  },
}
