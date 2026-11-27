import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function SettingsScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen title="Settings" description="Your Organization, members and roles, Brands and Product Profiles.">
      <AsyncView
        state={state}
        empty={{
          title: 'No Brands yet',
          detail: 'Create a Brand and fill in its Product Profile so Rules apply correctly.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
