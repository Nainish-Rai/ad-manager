import type { FindingState } from '@/server/domain/states'
import type { CheckVerdict, Layer, Severity } from '@/server/domain/verdict'

type Tone = 'destructive' | 'warning' | 'success' | 'info' | 'secondary'

export const SEVERITY_LABELS: Record<Severity, { label: string; tone: Tone }> = {
  S1: { label: 'S1 Blocker', tone: 'destructive' },
  S2: { label: 'S2 High', tone: 'warning' },
  S3: { label: 'S3 Medium', tone: 'warning' },
  S4: { label: 'S4 Info', tone: 'info' },
}

export const LAYER_LABELS: Record<Layer, string> = { regulatory: 'Regulatory', platform: 'Platform' }

/** "Compliant" always reads "Compliant — review pending" until a Review approves (CONTEXT.md). */
export const VERDICT_LABELS: Record<CheckVerdict, { label: string; tone: Tone }> = {
  compliant_review_pending: { label: 'Compliant — review pending', tone: 'success' },
  non_compliant: { label: 'Non-compliant', tone: 'warning' },
  blocked: { label: 'Blocked', tone: 'destructive' },
  incomplete: { label: 'No Verdict — Check incomplete', tone: 'secondary' },
}

export const FINDING_STATE_LABELS: Record<FindingState, string> = {
  open: 'Open',
  justified: 'Justified',
  dismissed: 'Dismissed',
  resolved_by_rewrite: 'Resolved by Rewrite',
  superseded: 'Superseded',
}
