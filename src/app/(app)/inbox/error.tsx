'use client'

import { InboxScreen } from '@/features/notifications/inbox-screen'
import { Button } from '@/ui/button'

/** Reading the inbox failed, such as the local database being unavailable. */
export default function InboxError({ reset }: { reset: () => void }) {
  return (
    <InboxScreen
      state={{
        status: 'error',
        message: {
          title: 'The inbox could not be loaded.',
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
