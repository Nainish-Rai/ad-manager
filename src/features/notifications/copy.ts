import type { DigestRunView, NotificationContent } from '@/server/services/notifications'
import type { BadgeProps } from '@/ui/badge'

type Tone = NonNullable<BadgeProps['variant']>

export const KIND_COPY: Record<NotificationContent['kind'], { label: string; tone: Tone }> = {
  review_requested: { label: 'Review requested', tone: 'info' },
  changes_requested: { label: 'Changes requested', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  needs_re_review: { label: 'Needs re-review', tone: 'warning' },
  daily_digest: { label: 'Daily digest', tone: 'info' },
  weekly_summary: { label: 'Weekly summary', tone: 'secondary' },
  unreadable: { label: 'Notification', tone: 'secondary' },
}

export function digestRunCopy(run: DigestRunView): { label: string; detail: string; tone: Tone } {
  switch (run.outcome) {
    case 'sent':
      return run.kind === 'daily_digest'
        ? {
            label: 'Daily digest sent',
            detail: `${run.matchCount} of ${run.updateCount} Regulatory Updates matched your Ads`,
            tone: 'info',
          }
        : {
            label: 'Weekly summary sent',
            detail: 'No Regulatory Update matched your Ads that week',
            tone: 'secondary',
          }
    case 'no_matches':
      return {
        label: 'No digest',
        detail:
          run.updateCount === 0
            ? 'No Regulatory Updates were stored that day'
            : `${run.updateCount} Regulatory ${run.updateCount === 1 ? 'Update' : 'Updates'} stored, none matched your Ads`,
        tone: 'secondary',
      }
    case 'covered_by_daily':
      return {
        label: 'No weekly summary',
        detail: 'Daily digests already went out that week',
        tone: 'secondary',
      }
  }
}
