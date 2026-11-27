'use client'

import { FdaLettersScreen } from '@/features/precedents/fda-letters-screen'
import { Button } from '@/ui/button'

/** Reading the stored letters failed, such as the local database being unavailable. */
export default function FdaLettersError({ reset }: { reset: () => void }) {
  return (
    <FdaLettersScreen
      state={{
        status: 'error',
        message: {
          title: 'The stored FDA letters could not be loaded.',
          action: 'Try again; if it keeps failing, check that the local database is migrated.',
        },
      }}
      retry={
        <Button size="default" variant="outline" onClick={reset}>
          Try again
        </Button>
      }
    />
  )
}
