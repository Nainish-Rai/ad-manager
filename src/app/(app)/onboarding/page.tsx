import { OnboardingScreen } from '@/features/onboarding/onboarding-screen'
import type { AsyncState } from '@/features/shared/async-view'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getOnboarding, type OnboardingView } from '@/server/services/onboarding'

export default async function Page() {
  const actor = await requireActor()
  if (!actor.ok) {
    return <OnboardingScreen state={{ status: 'denied', message: messages.onboarding[actor.reason] }} />
  }
  return <OnboardingScreen state={stateFor(await getOnboarding(actor.value))} />
}

function stateFor(result: Awaited<ReturnType<typeof getOnboarding>>): AsyncState<OnboardingView> {
  if (result.ok) return { status: 'success', data: result.value }
  return result.reason === 'forbidden_role'
    ? { status: 'denied', message: messages.onboarding.forbidden_role }
    : { status: 'error', message: messages.onboarding[result.reason] }
}
