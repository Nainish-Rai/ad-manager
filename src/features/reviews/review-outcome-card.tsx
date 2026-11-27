import type { ReviewOutcome } from '@/server/services/reviews-queries'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { DATE_TIME, outcomeHeadline, REVIEW_OUTCOME_LABELS } from './labels'

/** One decided Review: who decided what on which Ad Version, the signature and the comment or praise. */
export function ReviewOutcomeCard({ outcome }: { outcome: ReviewOutcome }) {
  const { label, tone } = REVIEW_OUTCOME_LABELS[outcome.state]
  return (
    <Card className="flex flex-col gap-2 p-4" data-review-id={outcome.reviewId}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={tone}>{label}</Badge>
        <span className="text-foreground font-medium">{outcomeHeadline(outcome)}</span>
        <span className="text-muted-foreground ml-auto text-xs">
          Ad Version {outcome.versionNumber} · {DATE_TIME.format(outcome.decidedAt)}
        </span>
      </div>
      {outcome.comment.status === 'given' ? (
        <p className="text-foreground bg-muted rounded-lg px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            {outcome.state === 'approved' ? 'Praise: ' : 'Comment: '}
          </span>
          {outcome.comment.text}
        </p>
      ) : null}
      {outcome.signature.status === 'signed' ? (
        <p className="text-muted-foreground text-xs">
          Signed “{outcome.signature.meaning}” after re-entering their password,{' '}
          {DATE_TIME.format(outcome.signature.signedAt)}.
        </p>
      ) : null}
    </Card>
  )
}
