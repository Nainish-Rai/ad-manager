import { matchClaims, type CheckInput, type CheckOptions, type CheckerFailure } from '../../compliance'
import { extractClaims, type ClaimType } from '../../compliance/checkers/claims/extract'

/**
 * The approved-claims constraint (#17). A candidate passes only when every health Claim in it matches an
 * Approved Claim; a Brand without Approved Claims gets copy with no health Claims at all. Claims of type
 * `other` (doctor-backed, licensed providers) are left to the Check, which reports them at S4.
 */

const HEALTH_CLAIM_TYPES: ReadonlySet<ClaimType> = new Set(['efficacy', 'quantitative', 'safety'])

export type ClaimsGateOutcome =
  | { status: 'passed' }
  | { status: 'rejected'; claims: readonly string[] }
  /** The claims checker could not run, so the candidate can't be shown to be safe. */
  | { status: 'unverified'; reason: CheckerFailure }

export async function passesClaimsGate(input: CheckInput, options: CheckOptions): Promise<ClaimsGateOutcome> {
  const approved = input.claims?.approved ?? []
  return approved.length > 0 ? onlyApprovedClaims(input, options) : noHealthClaims(input, options)
}

async function onlyApprovedClaims(input: CheckInput, options: CheckOptions): Promise<ClaimsGateOutcome> {
  const outcome = await matchClaims(input, options)
  switch (outcome.status) {
    case 'skipped':
      return noHealthClaims(input, options)
    case 'failed':
      return { status: 'unverified', reason: outcome.reason }
    case 'ran': {
      const unsupported = outcome.matches
        .filter((match) => match.status !== 'matched' && HEALTH_CLAIM_TYPES.has(match.claim.type))
        .map((match) => match.claim.text)
      return unsupported.length > 0 ? { status: 'rejected', claims: unsupported } : { status: 'passed' }
    }
  }
}

async function noHealthClaims(input: CheckInput, options: CheckOptions): Promise<ClaimsGateOutcome> {
  const extracted = await extractClaims(input, options.model)
  if (!extracted.ok) return { status: 'unverified', reason: extracted.reason }
  const health = extracted.value
    .filter((claim) => HEALTH_CLAIM_TYPES.has(claim.type))
    .map((claim) => claim.text)
  return health.length > 0 ? { status: 'rejected', claims: health } : { status: 'passed' }
}
