import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'

export function OnboardingScreen({ state = { status: 'empty' } }: { state?: AsyncState<never> }) {
  return (
    <Screen title="Onboarding" description="Scan your homepage, check a sample Ad and invite your Reviewer.">
      <AsyncView
        state={state}
        empty={{
          title: 'Onboarding has not started',
          detail: 'Enter your company website to see your first Check in under a minute.',
        }}
      >
        {() => null}
      </AsyncView>
    </Screen>
  )
}
