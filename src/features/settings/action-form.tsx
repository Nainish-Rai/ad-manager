'use client'

import { Fragment, useActionState, type ReactNode } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../shared/notice'
import type { FormState } from './actions'

type ActionFormProps = {
  action: (previous: FormState, formData: FormData) => Promise<FormState>
  submitLabel: string
  savedLabel?: string
  /** Fields and button on one row, for single-field forms. */
  inline?: boolean
  /**
   * Remounts the fields when it changes, so they show the saved values. React resets a form after its action,
   * and a select would otherwise fall back to the value it first rendered with.
   */
  fieldsKey?: string | number
  children?: ReactNode
}

/** A settings form bound to a server action: shows the Reason's copy on failure and a note once saved. */
export function ActionForm({
  action,
  submitLabel,
  savedLabel,
  inline,
  fieldsKey,
  children,
}: ActionFormProps) {
  const [state, formAction, pending] = useActionState(action, { status: 'idle' })
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
      {state.status === 'saved' && savedLabel ? <Notice tone="info">{savedLabel}</Notice> : null}
      <div className={inline ? 'flex flex-wrap items-end gap-3' : 'flex flex-col gap-4'}>
        <Fragment key={fieldsKey}>{children}</Fragment>
        <div>
          <Button type="submit" loading={pending} disabled={pending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}
