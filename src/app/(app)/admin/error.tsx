'use client'

import { AdminScreen } from '@/features/admin/admin-screen'
import { Button } from '@/ui/button'

/** Reading the queue failed, such as the local database being unavailable. */
export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <AdminScreen
      state={{
        status: 'error',
        message: {
          title: 'The Rule-change queue could not be loaded.',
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
