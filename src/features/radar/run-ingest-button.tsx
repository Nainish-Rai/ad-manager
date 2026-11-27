'use client'

import { useActionState } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../shared/notice'
import { runIngestNowAction } from './actions'

/** Starts an ingest of every source. Disabled while a run is in progress. */
export function RunIngestButton({ running }: { running: boolean }) {
  const [state, action, pending] = useActionState(runIngestNowAction, { status: 'idle' })
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <Button type="submit" loading={pending} disabled={pending || running}>
        {running ? 'Ingest running…' : 'Run ingest now'}
      </Button>
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
    </form>
  )
}
