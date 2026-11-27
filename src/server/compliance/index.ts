export { check, type CheckOptions } from './engine'
export { ruleDataSchema, WORDING_RULE_CHECK, type RuleData } from './checkers/rule-data'
export type {
  ApprovedClaimRef,
  Authority,
  BeforeAfterReading,
  ClaimCandidate,
  ClaimSearch,
  CheckInput,
  CheckProvenance,
  CheckResult,
  CheckRule,
  Checker,
  CheckerCoverage,
  CheckerFailure,
  EngineFinding,
  SkipReason,
  StructuredModel,
} from './types'
export {
  PROFILE_CHECKER_IDS,
  skippedProfileChecks,
  type ProfileCheckerId,
  type SkippedProfileCheck,
} from './checkers/profile'
export type { ProductProfileFact, ProductProfileFacts } from './types'
export { claimFindings, matchClaims, type ClaimMatch, type ClaimMatchOutcome } from './checkers/claims'
