import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function DashboardScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen
      title="Dashboard"
      description="What needs you today: Ads by state, pending Reviews and Regulatory Updates."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'Nothing needs you yet',
          detail:
            'Ads by state, pending Reviews, Needs re-review flags and recent Regulatory Updates appear here.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
