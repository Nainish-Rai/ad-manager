import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function AdminScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen
      title="Rule changes"
      description="AI-drafted Rule changes waiting for approval. Approving one bumps the Rule Pack version."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'No Rule changes waiting',
          detail: 'Rule changes drafted from Regulatory Updates appear here for approval.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
