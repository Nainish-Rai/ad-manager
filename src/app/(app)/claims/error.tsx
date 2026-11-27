'use client'

import { ClaimsScreen } from '@/features/claims/claims-screen'
import { Button } from '@/ui/button'

const LOAD_FAILED = { title: 'We could not load the Claims library.', action: 'Try again in a moment.' }

/** An unexpected failure loading the library (database unavailable, a bug); retry re-fetches the route. */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <ClaimsScreen
      state={{ status: 'error', message: LOAD_FAILED }}
      retry={
        <div>
          <Button variant="outline" onClick={() => retry()}>
            Try again
          </Button>
        </div>
      }
    />
  )
}
