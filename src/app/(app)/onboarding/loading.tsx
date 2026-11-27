import { OnboardingScreen } from '@/features/onboarding/onboarding-screen'

export default function Loading() {
  return <OnboardingScreen state={{ status: 'loading' }} />
}
