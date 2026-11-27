'use client'

import { PerformanceScreen } from '@/features/performance/performance-screen'
import { Button } from '@/ui/button'

/** Reading performance failed, such as the local database being unavailable. */
export default function PerformanceError({ reset }: { reset: () => void }) {
  return (
    <PerformanceScreen
      state={{
        status: 'error',
        message: {
          title: 'Performance could not be loaded.',
          action: 'Try again; if it keeps failing, check that the local database is migrated.',
        },
      }}
      retry={
        <Button variant="outline" onClick={reset}>
          Try again
        </Button>
      }
    />
  )
}
