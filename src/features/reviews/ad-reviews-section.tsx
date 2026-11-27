import Link from 'next/link'

import type { ReviewOutcome } from '@/server/services/reviews-queries'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { ReviewOutcomeCard } from './review-outcome-card'

/** On the Ad: every Review outcome, newest first, so the Marketer sees "Approved by <name>" and any comment. */
export function AdReviewsSection({
  adId,
  state,
}: {
  adId: string
  state: AsyncState<readonly ReviewOutcome[]>
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-8 pb-8">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-foreground font-medium">Reviews</h2>
        <Link href={`/ads/${adId}/audit`} className="text-foreground text-sm hover:underline">
          Audit trail
        </Link>
      </div>
      <AsyncView
        state={state}
        empty={{
          title: 'No Reviews yet',
          detail:
            'When a Reviewer approves, requests changes or rejects an Ad Version, the outcome appears here.',
        }}
      >
        {([latest, ...earlier]) => (
          <div className="flex flex-col gap-3">
            {latest ? <ReviewOutcomeCard outcome={latest} /> : null}
            {earlier.length > 0 ? <p className="text-muted-foreground text-xs">Earlier Reviews</p> : null}
            {earlier.map((outcome) => (
              <ReviewOutcomeCard key={outcome.reviewId} outcome={outcome} />
            ))}
          </div>
        )}
      </AsyncView>
    </div>
  )
}
