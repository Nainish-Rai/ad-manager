'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { FindingView } from '@/server/services/ads-queries'
import type { AdFields } from '@/server/services/ads-fields'
import type { RewritesReason, RewriteView } from '@/server/services/rewrites'
import { Button } from '@/ui/button'
import { Spinner } from '@/ui/spinner'

import type { UserMessage } from '../../shared/messages'
import { Notice } from '../../shared/notice'
import { applyRewriteAction, suggestRewritesAction } from './actions'
import { rememberAppliedRewrite } from './after-rewrite'

/** Every state the Rewrites of one Finding can be in (#12). Stale is derived from the editor's unsaved copy. */
type RewritesState =
  | { status: 'idle' }
  | { status: 'generating' }
  | { status: 'ready'; rewrites: readonly RewriteView[] }
  | { status: 'applying'; rewrites: readonly RewriteView[]; rewriteId: string }
  | { status: 'applied'; text: string }
  | { status: 'none_survived'; message: UserMessage }
  | { status: 'model_unavailable'; message: UserMessage }
  | { status: 'failed'; reason: RewritesReason; message: UserMessage; rewrites: readonly RewriteView[] }

type RewriteSuggestionsProps = {
  finding: FindingView
  adVersion: { id: string; number: number; fields: AdFields }
  /** The editor's current, possibly unsaved, copy. */
  fields: AdFields
  editable: boolean
}

/** The Finding card body slot: ask for Rewrites, preview them in place and apply one as a new Ad Version. */
export function RewriteSuggestions({ finding, adVersion, fields, editable }: RewriteSuggestionsProps) {
  const router = useRouter()
  const [state, setState] = useState<RewritesState>({ status: 'idle' })
  if (!editable || (finding.state !== 'open' && finding.state !== 'justified')) return null
  if (finding.span.source !== 'ad_field') {
    return (
      <p className="text-muted-foreground text-xs">Rewrites only cover the Ad copy. Change this by hand.</p>
    )
  }
  const field = finding.span.field
  const stale = (fields[field] ?? '') !== (adVersion.fields[field] ?? '')

  async function suggest() {
    setState({ status: 'generating' })
    const answer = await suggestRewritesAction({ findingId: finding.id, expectedAdVersionId: adVersion.id })
    if (answer.ok) return setState({ status: 'ready', rewrites: answer.rewrites })
    if (answer.reason === 'no_safe_rewrite')
      return setState({ status: 'none_survived', message: answer.message })
    if (answer.reason.startsWith('ai_'))
      return setState({ status: 'model_unavailable', message: answer.message })
    setState({ status: 'failed', reason: answer.reason, message: answer.message, rewrites: [] })
  }

  async function apply(rewrites: readonly RewriteView[], rewrite: RewriteView) {
    setState({ status: 'applying', rewrites, rewriteId: rewrite.id })
    const answer = await applyRewriteAction({
      findingId: finding.id,
      rewriteId: rewrite.id,
      expectedAdVersionId: adVersion.id,
    })
    if (!answer.ok) {
      return setState({ status: 'failed', reason: answer.reason, message: answer.message, rewrites })
    }
    rememberAppliedRewrite(answer.adVersionId, {
      text: rewrite.text,
      versionNumberFrom: adVersion.number,
      quickCheck: answer.quickCheck,
    })
    setState({ status: 'applied', text: rewrite.text })
    router.refresh()
  }

  const source = adVersion.fields[field] ?? ''
  return (
    <section className="flex flex-col gap-2 border-t pt-3" aria-live="polite" data-rewrites-for={finding.id}>
      <h3 className="text-foreground text-sm font-medium">Rewrites</h3>
      {stale && hasSuggestions(state) ? (
        <Notice tone="info">
          You edited this field since these Rewrites were suggested. Save or undo your change, then ask again.
        </Notice>
      ) : null}
      <RewritesBody
        state={state}
        source={source}
        stale={stale}
        onSuggest={suggest}
        onApply={apply}
        onReload={() => router.refresh()}
      />
    </section>
  )
}

function hasSuggestions(state: RewritesState): boolean {
  return state.status === 'ready' || state.status === 'applying'
}

function RewritesBody({
  state,
  source,
  stale,
  onSuggest,
  onApply,
  onReload,
}: {
  state: RewritesState
  source: string
  stale: boolean
  onSuggest: () => void
  onApply: (rewrites: readonly RewriteView[], rewrite: RewriteView) => void
  onReload: () => void
}) {
  switch (state.status) {
    case 'idle':
      return (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" onClick={onSuggest}>
            Suggest Rewrites
          </Button>
          <p className="text-muted-foreground text-xs">Each one is re-checked to add no new Findings.</p>
        </div>
      )
    case 'generating':
      return (
        <p className="text-muted-foreground flex items-center gap-2 text-sm" aria-busy>
          <Spinner aria-hidden /> Writing Rewrites and re-checking each one…
        </p>
      )
    case 'ready':
    case 'applying':
      return (
        <RewriteList
          rewrites={state.rewrites}
          source={source}
          applyingId={state.status === 'applying' ? state.rewriteId : undefined}
          disabled={stale || state.status === 'applying'}
          onApply={(rewrite) => onApply(state.rewrites, rewrite)}
        />
      )
    case 'applied':
      return (
        <Notice tone="info">
          Applied “{state.text}”. Creating the new Ad Version and re-running the Quick Check…
        </Notice>
      )
    case 'none_survived':
      return (
        <div className="flex flex-col gap-2">
          <Notice tone="warning">
            <span className="font-medium">No Rewrite survived the re-check.</span> {state.message.title}{' '}
            {state.message.action}
          </Notice>
          <Button variant="ghost" size="sm" className="self-start" onClick={onSuggest}>
            Try again
          </Button>
        </div>
      )
    case 'model_unavailable':
      return (
        <div className="flex flex-col gap-2">
          <Notice tone="destructive">
            <span className="font-medium">Rewrites are unavailable: {state.message.title}</span>{' '}
            {state.message.action}
          </Notice>
          <Button variant="outline" size="sm" className="self-start" onClick={onSuggest}>
            Try again
          </Button>
        </div>
      )
    case 'failed':
      return (
        <div className="flex flex-col gap-2" role="alert">
          <Notice tone={state.reason === 'stale_version' ? 'warning' : 'destructive'}>
            <span className="font-medium">{state.message.title}</span> {state.message.action}
          </Notice>
          {state.reason === 'stale_version' ? (
            <Button variant="outline" size="sm" className="self-start" onClick={onReload}>
              Reload the latest Ad Version
            </Button>
          ) : state.rewrites.length > 0 ? (
            <RewriteList
              rewrites={state.rewrites}
              source={source}
              disabled={stale}
              onApply={(rewrite) => onApply(state.rewrites, rewrite)}
            />
          ) : (
            <Button variant="outline" size="sm" className="self-start" onClick={onSuggest}>
              Try again
            </Button>
          )}
        </div>
      )
  }
}

function RewriteList({
  rewrites,
  source,
  applyingId,
  disabled,
  onApply,
}: {
  rewrites: readonly RewriteView[]
  source: string
  applyingId?: string
  disabled: boolean
  onApply: (rewrite: RewriteView) => void
}) {
  return (
    <ul className="flex flex-col gap-2">
      {rewrites.map((rewrite) => (
        <li key={rewrite.id} className="bg-muted/60 flex items-start gap-3 rounded-lg px-3 py-2">
          <p className="text-foreground min-w-0 flex-1 text-sm whitespace-pre-wrap">
            {source.slice(0, rewrite.start)}
            <ins className="rounded-sm bg-(--ok-tint) px-0.5 no-underline">{rewrite.text}</ins>
            {source.slice(rewrite.end)}
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            loading={applyingId === rewrite.id}
            onClick={() => onApply(rewrite)}
          >
            Apply
          </Button>
        </li>
      ))}
    </ul>
  )
}
