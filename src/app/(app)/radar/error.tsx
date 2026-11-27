'use client'

import { RadarScreen } from '@/features/radar/radar-screen'
import { Button } from '@/ui/button'

/** Reading the Radar failed, such as the local database being unavailable. */
export default function RadarError({ reset }: { reset: () => void }) {
  return (
    <RadarScreen
      state={{
        status: 'error',
        message: {
          title: 'The Radar could not be loaded.',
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
