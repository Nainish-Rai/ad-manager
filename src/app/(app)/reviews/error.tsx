'use client'

import { ReviewsScreen } from '@/features/reviews/reviews-screen'
import { Button } from '@/ui/button'

/** Reading the queue failed, such as the database being unavailable. */
export default function ReviewsError({ reset }: { reset: () => void }) {
  return (
    <ReviewsScreen
      state={{
        status: 'error',
        message: { title: 'The review queue could not be loaded.', action: 'Try again in a moment.' },
      }}
      retry={
        <Button variant="outline" className="self-start" onClick={reset}>
          Try again
        </Button>
      }
    />
  )
}
