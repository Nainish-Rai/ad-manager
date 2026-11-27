import type { FindingView } from '@/server/services/ads-queries'
import type { FindingDismissals } from '@/server/services/findings'

import { DATE_TIME } from '../labels'
import { DismissFinding } from './dismiss-finding'

export type DismissalSlots = {
  renderAction: (finding: FindingView) => React.ReactNode
  renderNote: (finding: FindingView) => React.ReactNode
}

/**
 * What the review screen puts in each Finding's slots: Dismiss beside the badges, only for a Reviewer who may
 * dismiss on this Ad Version and only on a live Finding; and who dismissed it and why under the message.
 */
export function dismissalSlots(dismissals: FindingDismissals, adVersionId: string): DismissalSlots {
  return {
    renderAction: (finding) =>
      dismissals.access.status === 'open' && (finding.state === 'open' || finding.state === 'justified') ? (
        <DismissFinding findingId={finding.id} adVersionId={adVersionId} severity={finding.displaySeverity} />
      ) : null,
    renderNote: (finding) => {
      const dismissal = dismissals.byFinding[finding.id]
      if (finding.state !== 'dismissed' || !dismissal) return null
      return (
        <p className="text-foreground bg-muted rounded-lg px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            Dismissed as wrong by {dismissal.reviewerName} · {DATE_TIME.format(dismissal.dismissedAt)}:{' '}
          </span>
          {dismissal.reason}
        </p>
      )
    },
  }
}

/** Nothing to offer or show: the actor can't read Dismissals, or the read failed. */
export const NO_DISMISSAL_SLOTS: DismissalSlots = { renderAction: () => null, renderNote: () => null }
