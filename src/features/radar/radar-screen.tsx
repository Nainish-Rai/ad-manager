import type { ReactNode } from 'react'

import type { RadarFilters as Filters, RadarView } from '@/server/services/radar'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { IngestPanel } from './ingest-panel'
import { RadarFilters } from './radar-filters'
import { RunIngestButton } from './run-ingest-button'
import { UpdateCard } from './update-card'

const NO_FILTERS: Filters = { source: 'all', affects: 'all', watched: 'all' }

export function RadarScreen({
  state = { status: 'empty' },
  filters = NO_FILTERS,
  canRunIngest = false,
  retry,
}: {
  state?: AsyncState<RadarView>
  filters?: Filters
  /** Offers "Run ingest now" on the empty state, before any run exists. */
  canRunIngest?: boolean
  retry?: ReactNode
}) {
  return (
    <Screen
      title="Radar"
      description="New FDA, FTC and Federal Register publications and the Ads they may affect."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No Regulatory Updates yet',
          detail:
            'The daily ingest adds FDA letters, Federal Register documents and FDA and FTC releases here.',
          action: canRunIngest ? <RunIngestButton running={false} /> : undefined,
        }}
      >
        {(view) => (
          <div className="flex flex-col gap-4">
            <IngestPanel view={view} />
            <RadarFilters filters={filters} hasWatches={view.watches.length > 0} />
            <UpdateList view={view} filters={filters} />
          </div>
        )}
      </AsyncView>
    </Screen>
  )
}

function UpdateList({ view, filters }: { view: RadarView; filters: Filters }) {
  if (view.updates.length === 0) {
    const filtered = filters.source !== 'all' || filters.affects !== 'all' || filters.watched !== 'all'
    return (
      <Card className="text-muted-foreground px-4 py-8 text-center text-sm">
        {view.storedUpdates === 0
          ? 'No Regulatory Updates stored yet. They appear here as the ingest stores them.'
          : filtered
            ? filters.affects === 'mine'
              ? 'No update mentions wording your Ads use. Clear the filter to see every update.'
              : 'No updates match these filters.'
            : 'No updates to show.'}
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {view.updates.map((update) => (
        <UpdateCard key={update.id} update={update} />
      ))}
    </div>
  )
}
