import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function AdsScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen title="Ads" description="Every Ad, its current Ad Version and its Verdict per Layer.">
      <AsyncView
        state={state}
        empty={{
          title: 'No Ads yet',
          detail: 'Ads you write or generate in the Studio appear here with their Verdict.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
