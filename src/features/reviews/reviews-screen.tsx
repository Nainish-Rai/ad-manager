import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function ReviewsScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen title="Reviews" description="Ad Versions awaiting your Review, riskiest first.">
      <AsyncView
        state={state}
        empty={{
          title: 'No Ads are waiting for Review',
          detail: 'When a Marketer submits an Ad Version, it appears here sorted by Severity.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
