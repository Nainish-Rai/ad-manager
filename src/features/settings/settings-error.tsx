'use client'

import { Button } from '@/ui/button'

import { AsyncView } from '../shared/async-view'
import { Screen } from '../shared/screen'

const LOAD_FAILED = { title: 'Settings could not load.', action: 'Try again in a moment.' }

/** An unexpected failure loading Brands or a Product Profile, with a retry. */
export function SettingsError({ retry }: { retry: () => void }) {
  return (
    <Screen title="Settings" description="Your Organization, members and roles, Brands and Product Profiles.">
      <AsyncView
        state={{ status: 'error', message: LOAD_FAILED }}
        empty={{ title: '', detail: '' }}
        retry={
          <div>
            <Button variant="outline" onClick={retry}>
              Try again
            </Button>
          </div>
        }
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
