'use client'

import { DashboardScreen } from '@/features/dashboard/dashboard-screen'
import { Button } from '@/ui/button'

/** Reading the Dashboard failed, such as the local database being unavailable. */
export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <DashboardScreen
      state={{
        status: 'error',
        message: {
          title: 'The Dashboard could not be loaded.',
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
