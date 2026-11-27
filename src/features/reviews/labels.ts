import type { ReviewOutcome } from '@/server/services/reviews-queries'

type Tone = 'destructive' | 'warning' | 'success' | 'info' | 'secondary' | 'outline'

export const REVIEW_OUTCOME_LABELS: Record<ReviewOutcome['state'], { label: string; tone: Tone }> = {
  approved: { label: 'Approved', tone: 'success' },
  changes_requested: { label: 'Changes requested', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'destructive' },
}

/** How the Marketer reads a decision: "Approved by Riley Chen". */
export function outcomeHeadline(outcome: Pick<ReviewOutcome, 'state' | 'reviewerName'>): string {
  switch (outcome.state) {
    case 'approved':
      return `Approved by ${outcome.reviewerName}`
    case 'changes_requested':
      return `Changes requested by ${outcome.reviewerName}`
    case 'rejected':
      return `Rejected by ${outcome.reviewerName}`
  }
}

/** Audit actions in plain words. Unknown actions (from a later slice) fall back to their key. */
const AUDIT_ACTION_LABELS: Record<string, string> = {
  ad_created: 'Created the Ad',
  ad_edited: 'Saved a new Ad Version',
  creative_uploaded: 'Uploaded an image (new Ad Version)',
  quick_check_run: 'Ran a Quick Check',
  ad_submitted: 'Submitted; full Check queued',
  'ad.submitted': 'Submitted for review',
  full_check_retried: 'Ran the full Check again',
  full_check_completed: 'Full Check completed',
  full_check_failed: 'Full Check failed',
  check_completed: 'Moved the Ad after the full Check',
  check_failed: 'Moved the Ad back to Draft after a failed Check',
  ad_sent_to_review: 'Sent to review',
  review_approved: 'Approved and signed',
  review_changes_requested: 'Requested changes',
  review_rejected: 'Rejected',
  'review.approved': 'Approved and signed',
  'review.changes_requested': 'Requested changes',
  'review.rejected': 'Rejected',
  signature_reauth_failed: 'Signature refused: wrong password',
  finding_dismissed: 'Dismissed a Finding as wrong; Verdict recomputed',
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action.replaceAll('_', ' ')
}

export const DATE_TIME = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })
