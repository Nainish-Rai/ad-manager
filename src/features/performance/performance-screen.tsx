import Link from 'next/link'
import type { ReactNode } from 'react'

import type { PerformanceView } from '@/server/services/performance'
import { Button } from '@/ui/button'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import { ImportForm } from './import-form'
import { ImportSummaryCard } from './import-summary'
import { AdMetricsTable, AngleMetricsTable, NoPerformanceData } from './metrics-tables'
import { VariantRankings } from './variant-ranking'

export function PerformanceScreen({
  state = { status: 'empty' },
  retry,
}: {
  state?: AsyncState<PerformanceView>
  retry?: ReactNode
}) {
  return (
    <Screen
      title="Performance"
      description="Import Meta or Google results to see which compliant Ads and angles win, and which Variants to try first."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No Ads yet',
          detail:
            'A performance CSV is matched to your Ads. Create Ads in the Studio, export them, then import their results here.',
          action: (
            <Button nativeButton={false} render={<Link href="/studio" />}>
              Go to Studio
            </Button>
          ),
        }}
      >
        {(view) => <PerformanceWorkspace view={view} />}
      </AsyncView>
    </Screen>
  )
}

function PerformanceWorkspace({ view }: { view: PerformanceView }) {
  return (
    <div className="flex flex-col gap-6">
      {view.canImport ? (
        <ImportForm />
      ) : (
        <Notice tone="info">Marketers and Admins import performance CSVs; you can view the results.</Notice>
      )}
      {view.latestImport.status === 'imported' ? (
        <ImportSummaryCard summary={view.latestImport.summary} />
      ) : null}
      {view.ads.length === 0 ? (
        <NoPerformanceData canImport={view.canImport} />
      ) : (
        <>
          <AngleMetricsTable angles={view.angles} />
          <AdMetricsTable ads={view.ads} />
        </>
      )}
      <VariantRankings rankings={view.rankings} />
    </div>
  )
}
