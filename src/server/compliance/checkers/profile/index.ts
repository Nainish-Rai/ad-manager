import type { CheckInput, ProductProfileFact } from '../../types'
import { COMPOUNDED_DISCLOSURE_CHECKER_ID, requiredForCompoundedDisclosure } from './compounded-disclosure'
import { COMPOUNDED_SAMENESS_CHECKER_ID, requiredForCompoundedSameness } from './compounded-sameness'
import {
  PRESCRIPTION_CERTIFICATION_CHECKER_ID,
  requiredForPrescriptionCertification,
} from './prescription-certification'
import type { FactRequirement } from './requirements'

export { compoundedDisclosureChecker } from './compounded-disclosure'
export { compoundedSamenessChecker } from './compounded-sameness'
export { prescriptionCertificationChecker } from './prescription-certification'
export { PRODUCT_PROFILE_RULE_CHECK } from './rules'

export const PROFILE_CHECKER_IDS = [
  COMPOUNDED_SAMENESS_CHECKER_ID,
  COMPOUNDED_DISCLOSURE_CHECKER_ID,
  PRESCRIPTION_CERTIFICATION_CHECKER_ID,
] as const
export type ProfileCheckerId = (typeof PROFILE_CHECKER_IDS)[number]

const REQUIREMENTS: Record<ProfileCheckerId, FactRequirement> = {
  [COMPOUNDED_SAMENESS_CHECKER_ID]: requiredForCompoundedSameness,
  [COMPOUNDED_DISCLOSURE_CHECKER_ID]: requiredForCompoundedDisclosure,
  [PRESCRIPTION_CERTIFICATION_CHECKER_ID]: requiredForPrescriptionCertification,
}

export type SkippedProfileCheck = { checkerId: ProfileCheckerId; missing: readonly ProductProfileFact[] }

/** The profile checkers a Check would skip with these facts, and the facts that would enable each. */
export function skippedProfileChecks(facts: CheckInput['productProfile']['facts']): SkippedProfileCheck[] {
  return PROFILE_CHECKER_IDS.map((checkerId) => ({
    checkerId,
    missing: REQUIREMENTS[checkerId](facts),
  })).filter((check) => check.missing.length > 0)
}
