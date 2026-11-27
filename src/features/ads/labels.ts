import type { AdState } from '@/server/domain/states'

type Tone = 'destructive' | 'warning' | 'success' | 'info' | 'secondary' | 'outline'

export const AD_STATE_LABELS: Record<AdState, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'secondary' },
  checking: { label: 'Checking', tone: 'info' },
  check_incomplete: { label: 'Check incomplete', tone: 'secondary' },
  blocked: { label: 'Blocked', tone: 'destructive' },
  non_compliant: { label: 'Non-compliant', tone: 'warning' },
  compliant_review_pending: { label: 'Compliant — review pending', tone: 'success' },
  in_review: { label: 'In review', tone: 'info' },
  approved: { label: 'Approved', tone: 'success' },
  changes_requested: { label: 'Changes requested', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'destructive' },
  needs_re_review: { label: 'Needs re-review', tone: 'warning' },
}

/** States where saving an edit has a consequence worth saying before the Marketer saves. */
export function editConsequence(state: AdState): string | undefined {
  switch (state) {
    case 'draft':
    case 'checking':
      return undefined
    case 'in_review':
      return 'Saving creates a new Draft Ad Version and voids the pending Review.'
    case 'approved':
    case 'needs_re_review':
      return 'Saving creates a new Draft Ad Version that needs its own Check and Review; this approval stays with the old version.'
    case 'check_incomplete':
    case 'blocked':
    case 'non_compliant':
    case 'compliant_review_pending':
    case 'changes_requested':
    case 'rejected':
      return 'Saving creates a new Draft Ad Version; submit it to run a new full Check.'
  }
}
