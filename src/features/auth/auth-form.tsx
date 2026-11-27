'use client'

import { useActionState, type ReactNode } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../shared/notice'
import type { FormState } from './actions'

type AuthFormProps = {
  action: (previous: FormState, formData: FormData) => Promise<FormState>
  submitLabel: string
  children: ReactNode
}

/** A form bound to a server action, showing the Reason's copy when it fails. */
export function AuthForm({ action, submitLabel, children }: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, { status: 'idle' })
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
      {children}
      <Button type="submit" loading={pending} disabled={pending}>
        {submitLabel}
      </Button>
    </form>
  )
}
