'use client'

import { LabelingScreen } from '@/features/admin/labeling/labeling-screen'
import { Button } from '@/ui/button'

/** Reading the eval set failed, such as the local database being unavailable. */
export default function LabelingError({ reset }: { reset: () => void }) {
  return (
    <LabelingScreen
      state={{
        status: 'error',
        message: {
          title: 'The eval set could not be loaded.',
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
