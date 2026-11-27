import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function StudioScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen
      title="Studio"
      description="Write a Brief and get Variants built from your Approved Claims, or write an Ad by hand."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'No Briefs yet',
          detail: 'Write a Brief to generate five Variants, each checked against the active Rule Packs.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
