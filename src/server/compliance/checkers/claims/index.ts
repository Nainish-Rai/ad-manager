import type { Severity } from '../../../domain/verdict'
import type {
  Checker,
  CheckerContext,
  CheckerFailure,
  CheckerFindingDraft,
  CheckInput,
  CheckRule,
  SkipReason,
} from '../../types'
import { extractClaims, type ClaimType } from './extract'
import { matchToApprovedClaims, type ClaimMatch } from './match'

export type { ClaimType, ExtractedClaim } from './extract'
export type { ClaimMatch } from './match'

export type ClaimMatchOutcome =
  | { status: 'ran'; matches: readonly ClaimMatch[] }
  | { status: 'skipped'; reason: Extract<SkipReason, 'no_claims_library'> }
  | { status: 'failed'; reason: CheckerFailure }

/** A seeded Rule with this code supplies the id, Layer and citation for unsubstantiated-claim Findings. */
export const UNSUBSTANTIATED_CLAIM_RULE_CODE = 'unsubstantiated_claim'

const FALLBACK_RULE = {
  id: 'claims.unsubstantiated',
  layer: 'regulatory',
  citation:
    'FTC Act §§ 5 and 12; FTC Health Products Compliance Guidance (2022): health claims need competent and reliable scientific evidence.',
} as const

/**
 * Efficacy and quantitative Claims need evidence most; unmatched ones are S2 (#10). A partial match whose
 * unsupported part is a number is still an unsubstantiated number, so it stays S2.
 */
const SEVERITY_BY_STATUS: Record<'unmatched' | 'partially_matched', Record<ClaimType, Severity>> = {
  unmatched: { efficacy: 'S2', quantitative: 'S2', safety: 'S4', other: 'S4' },
  partially_matched: { efficacy: 'S3', quantitative: 'S2', safety: 'S4', other: 'S4' },
}

/**
 * Extract the Claims in an Ad Version and match each to the Brand's Approved Claims.
 * Used by the checker and by the Claims screen, which shows the supporting Approved Claim and page.
 */
export async function matchClaims(input: CheckInput, context: CheckerContext): Promise<ClaimMatchOutcome> {
  const approved = input.claims?.approved ?? []
  if (approved.length === 0) return { status: 'skipped', reason: 'no_claims_library' }
  const extracted = await extractClaims(input, context.model)
  if (!extracted.ok) return { status: 'failed', reason: extracted.reason }
  const matched = await matchToApprovedClaims(extracted.value, approved, context)
  if (!matched.ok) return { status: 'failed', reason: matched.reason }
  return { status: 'ran', matches: matched.value }
}

export const claimsChecker: Checker = {
  id: 'claims',
  layer: 'regulatory',
  async run(input, context) {
    const outcome = await matchClaims(input, context)
    switch (outcome.status) {
      case 'ran':
        return { status: 'ran', findings: claimFindings(outcome.matches, input.rules) }
      case 'skipped':
        return { status: 'skipped', reason: outcome.reason }
      case 'failed':
        return { status: 'failed', reason: outcome.reason }
    }
  },
}

type ClaimsRule = { id: string; layer: CheckRule['layer']; citation: string }

function ruleFor(rules: readonly CheckRule[]): ClaimsRule {
  const rule = rules.find((entry) => entry.code === UNSUBSTANTIATED_CLAIM_RULE_CODE)
  if (!rule) return FALLBACK_RULE
  return { id: rule.id, layer: rule.layer, citation: rule.citation.sourceText }
}

/** The Findings a set of matches raises: unmatched or partly matched Claims; matched ones raise none. */
export function claimFindings(
  matches: readonly ClaimMatch[],
  rules: readonly CheckRule[],
): CheckerFindingDraft[] {
  const rule = ruleFor(rules)
  return matches.flatMap((match) => {
    switch (match.status) {
      case 'matched':
        return []
      case 'partially_matched':
        return [
          draft(match, rule, SEVERITY_BY_STATUS.partially_matched[match.claim.type], partialMessage(match)),
        ]
      case 'unmatched':
        return [
          draft(
            match,
            rule,
            SEVERITY_BY_STATUS.unmatched[match.claim.type],
            `Unsubstantiated ${match.claim.type} Claim, matching no Approved Claim: "${match.claim.text}"`,
          ),
        ]
    }
  })
}

function partialMessage(match: Extract<ClaimMatch, { status: 'partially_matched' }>): string {
  const { approvedClaim } = match
  const source = `${approvedClaim.sourceDocumentTitle ?? 'source document'}, page ${approvedClaim.sourcePage}`
  return `Partly substantiated: "${match.unsupportedPart}" goes beyond the Approved Claim "${approvedClaim.text}" (${source}).`
}

function draft(
  match: ClaimMatch,
  rule: ClaimsRule,
  severity: Severity,
  message: string,
): CheckerFindingDraft {
  return {
    ruleId: rule.id,
    layer: rule.layer,
    severity,
    confidence: match.confidence,
    span: match.claim.span,
    citation: rule.citation,
    message,
  }
}
