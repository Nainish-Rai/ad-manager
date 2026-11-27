'use client'

import { ReviewScreen } from '@/features/reviews/review-screen'
import { Button } from '@/ui/button'

/** Reading the Ad Version failed, such as the database being unavailable. */
export default function ReviewError({ reset }: { reset: () => void }) {
  return (
    <ReviewScreen
      state={{
        status: 'error',
        message: { title: 'This Ad Version could not be loaded.', action: 'Try again in a moment.' },
      }}
      retry={
        <Button variant="outline" className="self-start" onClick={reset}>
          Try again
        </Button>
      }
    />
  )
}
