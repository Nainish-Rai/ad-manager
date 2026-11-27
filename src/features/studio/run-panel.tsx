'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useState, useTransition } from 'react'

import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import type { RunView } from '@/server/services/studio'
import { Button } from '@/ui/button'
import { Task, TaskList } from '@/ui/task-list'

import { messages, type UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'
import { generateAgainAction, saveVariantsAction, type BriefFormState } from './actions'
import { draftTask, variantTask } from './labels'
import { VariantCard } from './variant-card'

/** While a run is queued or running, re-read the page this often so progress appears on its own. */
export const RUN_POLL_MS = 2000

/** One run of Variants: progress while it runs, then each Variant with its Verdict per Layer. */
export function RunPanel({ run }: { run: RunView }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Variants">
      <RunHeader run={run} />
      {run.claimsMode === 'no_claims' ? (
        <Notice tone="warning">
          <span className="font-medium">{messages.studio.no_approved_claims.title}</span> These Variants use
          only non-claim copy; any health claim was dropped.
        </Notice>
      ) : null}
      <RunStatus run={run} />
      <ul className="flex flex-col gap-3">
        {shownVariants(run).map((variant) => (
          <li key={variant.id}>
            <VariantCard
              variant={variant}
              channel={run.brief.channel}
              selected={selected.has(variant.id)}
              onToggle={() => toggle(variant.id)}
            />
          </li>
        ))}
      </ul>
      <SaveBar runId={run.id} selected={selected} onSaved={() => setSelected(new Set())} />
    </section>
  )
}

/** When the whole run failed, the run's notice already says why; repeating it on each Variant adds nothing. */
function shownVariants(run: RunView): RunView['variants'] {
  if (run.state.status !== 'failed') return run.variants
  return run.variants.filter((variant) => variant.status !== 'failed')
}

function RunHeader({ run }: { run: RunView }) {
  return (
    <header className="flex flex-col gap-0.5">
      <h2 className="text-foreground font-medium">{run.brief.angle}</h2>
      <p className="text-muted-foreground text-sm">
        {run.brief.brandName} · {CHANNEL_LABELS[run.brief.channel]} · for {run.brief.audience}
      </p>
    </header>
  )
}

function RunStatus({ run }: { run: RunView }) {
  switch (run.state.status) {
    case 'queued':
    case 'running':
      return run.state.stalled ? (
        <div className="flex flex-col gap-3">
          <Notice tone="warning">
            This run is taking much longer than expected and may have been interrupted. Start a new run for
            this Brief.
          </Notice>
          <GenerateAgain briefId={run.brief.id} />
        </div>
      ) : (
        <RunProgress run={run} />
      )
    case 'done':
      return null
    case 'failed':
      return (
        <div className="flex flex-col gap-3" role="alert">
          <Notice tone="destructive">
            <span className="font-medium">{messages.studio[run.state.reason].title}</span>{' '}
            {messages.studio[run.state.reason].action}
          </Notice>
          <GenerateAgain briefId={run.brief.id} />
        </div>
      )
  }
}

function RunProgress({ run }: { run: RunView }) {
  const router = useRouter()
  useEffect(() => {
    const interval = setInterval(() => router.refresh(), RUN_POLL_MS)
    return () => clearInterval(interval)
  }, [router])
  const draft = draftTask(run)
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <TaskList title={`Generating ${run.variants.length} Variants`} className="max-w-none">
        <Task state={draft.state}>{draft.label}</Task>
        {run.variants.map((variant) => {
          const task = variantTask(variant)
          return (
            <Task key={variant.id} state={task.state}>
              {task.label}
            </Task>
          )
        })}
      </TaskList>
      <p className="text-muted-foreground text-xs">
        You can leave this page. The run keeps going and the Variants will be here when you come back.
      </p>
    </div>
  )
}

function GenerateAgain({ briefId }: { briefId: string }) {
  const [state, formAction, pending] = useActionState<BriefFormState, FormData>(generateAgainAction, {
    status: 'idle',
  })
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  return (
    <form action={formAction} className="flex flex-col gap-2">
      {state.status === 'error' ? <MessageNotice message={state.message} /> : null}
      <input type="hidden" name="briefId" value={briefId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <Button type="submit" variant="outline" loading={pending} disabled={pending} className="self-start">
        Generate again
      </Button>
    </form>
  )
}

type SaveState =
  | { status: 'idle' }
  | { status: 'saved'; adIds: readonly string[] }
  | { status: 'error'; message: UserMessage }

function SaveBar({
  runId,
  selected,
  onSaved,
}: {
  runId: string
  selected: ReadonlySet<string>
  onSaved: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [state, setState] = useState<SaveState>({ status: 'idle' })
  const save = () =>
    startTransition(async () => {
      const result = await saveVariantsAction({ runId, variantIds: [...selected] })
      if (!result.ok) {
        setState({ status: 'error', message: result.message })
        return
      }
      setState({ status: 'saved', adIds: result.adIds })
      onSaved()
      router.refresh()
    })
  return (
    <div className="flex flex-col gap-2">
      {state.status === 'error' ? <MessageNotice message={state.message} /> : null}
      {state.status === 'saved' ? (
        <Notice tone="info">
          Saved {state.adIds.length} Variant{state.adIds.length === 1 ? '' : 's'} as Draft Ads. Open one to
          add a Destination and submit it for the full Check.{' '}
          <Link href="/ads" className="underline underline-offset-2">
            Go to Ads
          </Link>
        </Notice>
      ) : null}
      {selected.size > 0 ? (
        <Button onClick={save} loading={pending} disabled={pending} className="self-start">
          Save {selected.size} as Ad{selected.size === 1 ? '' : 's'}
        </Button>
      ) : null}
    </div>
  )
}

function MessageNotice({ message }: { message: UserMessage }) {
  return (
    <Notice tone="destructive">
      <span className="font-medium">{message.title}</span> {message.action}
    </Notice>
  )
}
