/** Explicit states from #2, section 4. Each is a closed union so a forgotten state fails lint. */

export const AD_STATES = [
  'draft',
  'checking',
  'check_incomplete',
  'blocked',
  'non_compliant',
  'compliant_review_pending',
  'in_review',
  'approved',
  'changes_requested',
  'rejected',
  'needs_re_review',
] as const
export type AdState = (typeof AD_STATES)[number]

export type CheckState = 'queued' | 'running' | 'completed' | 'completed_with_gaps' | 'failed'

export type FindingState = 'open' | 'justified' | 'dismissed' | 'resolved_by_rewrite' | 'superseded'

export type VariantGenerationState =
  | { status: 'drafting' }
  | { status: 'checking'; round: number }
  | { status: 'done' }
  | { status: 'done_with_unresolved_findings' }
  | { status: 'failed' }

export type DestinationScanState =
  'fetched' | 'redirected' | 'unreachable' | 'blocked' | 'no_text' | 'timed_out'

export type RegulatoryUpdateState =
  'fetched' | 'extracted' | 'drafted_rule_change' | 'approved' | 'rejected' | 'duplicate' | 'parse_failed'

export type ReviewState = 'pending' | 'approved' | 'changes_requested' | 'rejected' | 'void'

export type ExportState = 'ready' | 'generating' | 'downloaded' | 'denied'

export type RuleChangeState = 'pending' | 'approved' | 'rejected'
