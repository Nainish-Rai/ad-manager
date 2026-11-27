import Link from 'next/link'

import type { Studio } from '@/server/services/studio'
import { Button } from '@/ui/button'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { BriefForm } from './brief-form'
import { RecentRuns } from './recent-runs'
import { RunPanel } from './run-panel'

export function StudioScreen({ state = { status: 'empty' } }: { state?: AsyncState<Studio> }) {
  return (
    <Screen
      title="Studio"
      description="Write a Brief and get Variants built from your Approved Claims, or write an Ad by hand."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'No Brands yet',
          detail:
            'A Brief names a Brand, whose Approved Claims and Product Profile the Variants use. An Admin adds Brands in Settings.',
          action: (
            <Button nativeButton={false} render={<Link href="/settings" />}>
              Go to Settings
            </Button>
          ),
        }}
      >
        {(studio) => <StudioWorkspace studio={studio} />}
      </AsyncView>
    </Screen>
  )
}

function StudioWorkspace({ studio }: { studio: Studio }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[20rem_1fr]">
      <div className="flex flex-col gap-6">
        <BriefForm brands={studio.brands} />
        <RecentRuns
          runs={studio.recentRuns}
          current={studio.run.status === 'found' ? studio.run.run.id : undefined}
        />
      </div>
      {studio.run.status === 'found' ? (
        <RunPanel key={studio.run.run.id} run={studio.run.run} />
      ) : (
        <NoRunYet />
      )}
    </div>
  )
}

function NoRunYet() {
  return (
    <div className="text-muted-foreground flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-6 py-14 text-center">
      <p className="text-foreground font-medium">No Briefs yet</p>
      <p className="max-w-sm">
        Write a Brief to generate five Variants. Each is checked against the active Rule Packs and revised up
        to three times.
      </p>
    </div>
  )
}
