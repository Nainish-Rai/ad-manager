import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function RadarScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen
      title="Radar"
      description="New FDA, FTC and Federal Register publications and the Ads they may affect."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'No Regulatory Updates yet',
          detail:
            'The daily ingest adds FDA letters, Federal Register documents and FDA and FTC releases here.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
