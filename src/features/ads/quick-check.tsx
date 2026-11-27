'use client'

import { useEffect, useRef, useState } from 'react'

import type { CheckResult } from '@/server/compliance'
import {
  fieldLabel,
  QUICK_CHECK_DEBOUNCE_MS,
  type AdFields,
  type Channel,
} from '@/server/services/ads-fields'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { CheckFindings, VerdictBadge, type FindingCardData } from '../findings'
import type { UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'
import { quickCheckAction } from './actions'

/** A Quick Check of the editor's unsaved text. Advisory only: never the Verdict. */
export type QuickCheckState =
  | { status: 'not_run' }
  | { status: 'waiting' }
  | { status: 'running' }
  | { status: 'outdated'; result: CheckResult; running: boolean }
  | { status: 'done'; result: CheckResult }
  | { status: 'failed'; message: UserMessage }

/** Runs a Quick Check QUICK_CHECK_DEBOUNCE_MS after the last change; late answers for older text are dropped. */
export function useQuickCheck(adId: string, channel: Channel, initial?: QuickCheckState) {
  // `initial` is the Quick Check applying a Rewrite already re-ran on this Ad Version (#12).
  const [state, setState] = useState<QuickCheckState>(initial ?? { status: 'not_run' })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function run(fields: AdFields) {
    const request = ++latest.current
    setState((current) => outdatedFrom(current, true))
    const answer = await quickCheckAction({ adId, channel, fields })
    if (request !== latest.current) return
    setState(
      answer.ok ? { status: 'done', result: answer.result } : { status: 'failed', message: answer.message },
    )
  }

  function schedule(fields: AdFields) {
    clearTimeout(timer.current)
    latest.current++
    setState((current) => outdatedFrom(current, false))
    timer.current = setTimeout(() => void run(fields), QUICK_CHECK_DEBOUNCE_MS)
  }

  return { state, schedule }
}

function outdatedFrom(current: QuickCheckState, running: boolean): QuickCheckState {
  switch (current.status) {
    case 'done':
      return { status: 'outdated', result: current.result, running }
    case 'outdated':
      return { ...current, running }
    case 'not_run':
    case 'waiting':
    case 'running':
    case 'failed':
      return running ? { status: 'running' } : { status: 'waiting' }
  }
}

export function QuickCheckPanel({
  state,
  channel,
  fields,
}: {
  state: QuickCheckState
  channel: Channel
  fields: AdFields
}) {
  return (
    <Card className="flex flex-col gap-3 p-4" aria-live="polite">
      <div>
        <h2 className="text-foreground font-medium">Quick Check</h2>
        <p className="text-muted-foreground text-xs">Advisory while you type. Never counts as the Verdict.</p>
      </div>
      <QuickCheckBody state={state} channel={channel} fields={fields} />
    </Card>
  )
}

function QuickCheckBody({
  state,
  channel,
  fields,
}: {
  state: QuickCheckState
  channel: Channel
  fields: AdFields
}) {
  switch (state.status) {
    case 'not_run':
      return <p className="text-muted-foreground">Runs a few seconds after you pause typing.</p>
    case 'waiting':
      return <p className="text-muted-foreground">Waiting for you to pause…</p>
    case 'running':
      return <Running />
    case 'failed':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      )
    case 'outdated':
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="info">Outdated: you changed the copy since this Quick Check.</Notice>
          {state.running ? <Running /> : null}
          <div className="opacity-60">
            <QuickResult result={state.result} channel={channel} fields={fields} />
          </div>
        </div>
      )
    case 'done':
      return <QuickResult result={state.result} channel={channel} fields={fields} />
  }
}

function Running() {
  return (
    <p className="text-muted-foreground flex items-center gap-2">
      <Spinner aria-hidden /> Checking…
    </p>
  )
}

function QuickResult({
  result,
  channel,
  fields,
}: {
  result: CheckResult
  channel: Channel
  fields: AdFields
}) {
  const findings: FindingCardData[] = result.findings.map((finding, index) => ({
    ...finding,
    id: `quick-${index}`,
  }))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-xs">Would be</span>
        <VerdictBadge verdict={result.overallVerdict} />
      </div>
      <CheckFindings
        findings={findings}
        coverage={result.coverage}
        completeness={result.completeness}
        sourceFor={(finding) =>
          finding.span.source === 'ad_field'
            ? { label: fieldLabel(channel, finding.span.field), text: fields[finding.span.field] ?? '' }
            : undefined
        }
      />
    </div>
  )
}
