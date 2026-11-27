'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useEffect } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../../shared/notice'
import {
  acceptUnqueuedExamplesAction,
  exportEvalSetAction,
  fillEvalSetAction,
  retryFailedPrelabelsAction,
  type LabelingActionState,
} from './actions'

const POLL_MS = 4000

/** Builds the set, or tops it up after rejections; pre-labeling continues after the response. */
export function BuildSetButton({ label }: { label: string }) {
  const [state, action, pending] = useActionState(fillEvalSetAction, { status: 'idle' })
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <Button type="submit" size="default" loading={pending} disabled={pending}>
        {pending ? 'Adding examples…' : label}
      </Button>
      <ActionResult state={state} />
    </form>
  )
}

export function RetryFailedButton() {
  const [state, action, pending] = useActionState(retryFailedPrelabelsAction, { status: 'idle' })
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <Button type="submit" size="default" variant="outline" loading={pending} disabled={pending}>
        Retry failed pre-labels
      </Button>
      <ActionResult state={state} />
    </form>
  )
}

/** Bulk-accepting the unqueued AI labels, and writing the reviewed set to evals/. */
export function ExportControls() {
  const [accepted, acceptAction, accepting] = useActionState(acceptUnqueuedExamplesAction, { status: 'idle' })
  const [exported, exportAction, exporting] = useActionState(exportEvalSetAction, { status: 'idle' })
  const busy = accepting || exporting
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <form action={acceptAction}>
          <Button type="submit" size="default" variant="outline" loading={accepting} disabled={busy}>
            Accept AI labels not queued for the owner
          </Button>
        </form>
        <form action={exportAction}>
          <Button type="submit" size="default" variant="outline" loading={exporting} disabled={busy}>
            Export JSON to evals/
          </Button>
        </form>
      </div>
      <ActionResult state={accepted} />
      <ActionResult state={exported} />
    </div>
  )
}

/** Re-reads the board while examples are waiting for the AI. Leaving the page does not stop pre-labeling. */
export function PrelabelPoller() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [router])
  return null
}

export function ActionResult({ state }: { state: LabelingActionState }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'done':
      return (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          {state.summary}
        </p>
      )
    case 'error':
      return (
        <Notice tone="destructive">
          {state.message.title} {state.message.action}
        </Notice>
      )
  }
}
