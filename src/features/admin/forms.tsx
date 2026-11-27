'use client'

import { useActionState, useState } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../shared/notice'
import {
  approveRuleChangeAction,
  draftRuleChangesAction,
  rejectRuleChangeAction,
  resumeRecheckAction,
  setPolicyFlagAction,
  type AdminActionState,
} from './actions'

const IDLE: AdminActionState = { status: 'idle' }

function Outcome({ state }: { state: AdminActionState }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'done':
      return <Notice tone="info">{state.message}</Notice>
    case 'error':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      )
  }
}

/** Approve and Reject for one drafted Rule change. Approve is disabled when the change cannot apply. */
export function DecisionForms({
  ruleChangeId,
  authority,
  canApprove,
}: {
  ruleChangeId: string
  authority: string
  canApprove: boolean
}) {
  // One key per rendering of the card, so a double click approves once.
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [approved, approve, approving] = useActionState(approveRuleChangeAction, IDLE)
  const [rejected, reject, rejecting] = useActionState(rejectRuleChangeAction, IDLE)
  const [rejectOpen, setRejectOpen] = useState(false)
  const busy = approving || rejecting
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <form action={approve}>
          <input type="hidden" name="ruleChangeId" value={ruleChangeId} />
          <input type="hidden" name="authority" value={authority} />
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <Button type="submit" loading={approving} disabled={busy || !canApprove}>
            Approve and bump version
          </Button>
        </form>
        <Button variant="outline" disabled={busy} onClick={() => setRejectOpen((open) => !open)}>
          Reject…
        </Button>
      </div>
      {rejectOpen ? (
        <form action={reject} className="flex flex-col gap-2">
          <input type="hidden" name="ruleChangeId" value={ruleChangeId} />
          <label htmlFor={`reject-${ruleChangeId}`} className="text-foreground text-sm">
            Reason for rejecting
          </label>
          <textarea
            id={`reject-${ruleChangeId}`}
            name="reason"
            rows={2}
            required
            placeholder="Why this change should not go into the Rule Pack"
            className="border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3"
          />
          <div>
            <Button type="submit" variant="destructive" loading={rejecting} disabled={busy}>
              Reject change
            </Button>
          </div>
        </form>
      ) : null}
      <Outcome state={approved} />
      <Outcome state={rejected} />
    </div>
  )
}

export function PolicyFlagToggle({
  rulePackId,
  authority,
  flagKey,
  enabled,
}: {
  rulePackId: string
  authority: string
  flagKey: string
  enabled: boolean
}) {
  const [state, action, pending] = useActionState(setPolicyFlagAction, IDLE)
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="rulePackId" value={rulePackId} />
      <input type="hidden" name="authority" value={authority} />
      <input type="hidden" name="key" value={flagKey} />
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending}>
        {enabled ? 'Turn off' : 'Turn on'}
      </Button>
      <Outcome state={state} />
    </form>
  )
}

export function DraftChangesButton({
  regulatoryUpdateId,
  drafting,
}: {
  regulatoryUpdateId: string
  drafting: boolean
}) {
  const [state, action, pending] = useActionState(draftRuleChangesAction, IDLE)
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="regulatoryUpdateId" value={regulatoryUpdateId} />
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending || drafting}>
        {pending || drafting ? 'Drafting…' : 'Draft changes'}
      </Button>
      <Outcome state={state} />
    </form>
  )
}

export function ResumeRecheckButton({ recheckRunId }: { recheckRunId: string }) {
  const [state, action, pending] = useActionState(resumeRecheckAction, IDLE)
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="recheckRunId" value={recheckRunId} />
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending}>
        Resume re-check
      </Button>
      <Outcome state={state} />
    </form>
  )
}
