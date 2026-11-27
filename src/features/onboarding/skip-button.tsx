'use client'

import { useActionState } from 'react'

import type { OnboardingStep } from '@/server/services/onboarding'
import { Button } from '@/ui/button'

import { skipStepAction } from './actions'

/** Skip one onboarding step; it stays on the onboarding screen to finish later. */
export function SkipButton({ step, label = 'Skip for now' }: { step: OnboardingStep; label?: string }) {
  const [state, action, pending] = useActionState(skipStepAction, { status: 'idle' })
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="step" value={step} />
      <Button type="submit" variant="ghost" loading={pending} disabled={pending}>
        {label}
      </Button>
      {state.status === 'error' ? (
        <span className="text-destructive text-sm">{state.message.title}</span>
      ) : null}
    </form>
  )
}
