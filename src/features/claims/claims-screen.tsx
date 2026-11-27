import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function ClaimsScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen title="Claims" description="Source documents and the Approved Claims each Brand may make.">
      <AsyncView
        state={state}
        empty={{
          title: 'No Approved Claims yet',
          detail: 'Upload a source document to a Brand, then create Approved Claims linked to its pages.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
