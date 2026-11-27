export const SEVERITIES = ['S1', 'S2', 'S3', 'S4'] as const
export type Severity = (typeof SEVERITIES)[number]

export const LAYERS = ['regulatory', 'platform'] as const
export type Layer = (typeof LAYERS)[number]

export type Verdict = 'compliant_review_pending' | 'non_compliant' | 'blocked'

/**
 * Whether a Check's Verdict can be trusted. Skipped checkers (missing Product Profile facts, no Destination)
 * are allowed but shown; a failed checker makes the Check incomplete, and an incomplete Check never reads as
 * Compliant or Non-compliant (fail closed).
 */
export type CheckCompleteness = 'complete' | 'with_skipped_checks' | 'incomplete'

/** A Check's overall outcome: a Verdict, or `incomplete` when a checker failed and nothing blocked. */
export type CheckVerdict = Verdict | 'incomplete'

/** An S1 blocks even when the Check is incomplete; otherwise a failed checker leaves no Verdict to act on. */
export function checkVerdictFor(verdict: Verdict, completeness: CheckCompleteness): CheckVerdict {
  if (verdict === 'blocked') return 'blocked'
  return completeness === 'incomplete' ? 'incomplete' : verdict
}

/** Findings the engine is less sure of than this display as S4 (#1, Lifecycle). */
export const LOW_CONFIDENCE_THRESHOLD = 0.6

export function displaySeverity(severity: Severity, confidence: number): Severity {
  return confidence < LOW_CONFIDENCE_THRESHOLD ? 'S4' : severity
}

/** Any S1 → Blocked; any S2 or S3 → Non-compliant; otherwise Compliant — review pending. */
export function verdictForSeverities(severities: readonly Severity[]): Verdict {
  if (severities.includes('S1')) return 'blocked'
  if (severities.includes('S2') || severities.includes('S3')) return 'non_compliant'
  return 'compliant_review_pending'
}

const VERDICT_RANK: Record<Verdict, number> = {
  compliant_review_pending: 0,
  non_compliant: 1,
  blocked: 2,
}

/** The Ad's overall Verdict is the worse of its Layer Verdicts. */
export function worseVerdict(a: Verdict, b: Verdict): Verdict {
  return VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b
}
