'use client'

import { useEffect, useState } from 'react'

import type { PrecedentView } from '@/server/services/precedents'
import { Skeleton } from '@/ui/skeleton'

import { PrecedentCard } from '../precedents/precedent-card'
import type { UserMessage } from '../shared/messages'
import { precedentsForRuleAction, type PrecedentsResult } from './editor-actions'

type PrecedentsState =
  | { status: 'loading' }
  | { status: 'success'; precedents: readonly PrecedentView[] }
  | { status: 'error'; message: UserMessage }

/** Several Findings can share a Rule; each Rule's Precedents are read once per page. */
const requests = new Map<string, Promise<PrecedentsResult>>()

function precedentsFor(ruleId: string): Promise<PrecedentsResult> {
  const pending = requests.get(ruleId) ?? precedentsForRuleAction({ ruleId })
  requests.set(ruleId, pending)
  return pending
}

/** The Finding card footer slot: enforcement letters that cited wording this Finding's Rule targets (#7). */
export function FindingPrecedents({ ruleId }: { ruleId: string }) {
  const [state, setState] = useState<PrecedentsState>({ status: 'loading' })
  useEffect(() => {
    let current = true
    void precedentsFor(ruleId)
      .catch(() => ({ ok: false as const, message: COULD_NOT_LOAD }))
      .then((answer) => {
        if (!current) return
        setState(
          answer.ok
            ? { status: 'success', precedents: answer.precedents }
            : { status: 'error', message: answer.message },
        )
      })
    return () => {
      current = false
    }
  }, [ruleId])
  switch (state.status) {
    case 'loading':
      return <Skeleton className="h-16 w-full" />
    case 'error':
      return (
        <p className="text-muted-foreground text-xs">
          Precedents could not be loaded. {state.message.title} {state.message.action}
        </p>
      )
    case 'success':
      if (state.precedents.length === 0) {
        return (
          <p className="text-muted-foreground text-xs">No enforcement letter has cited this wording yet.</p>
        )
      }
      return (
        <div className="flex flex-col gap-2" data-precedents-for={ruleId}>
          <p className="text-muted-foreground text-xs">Precedents</p>
          {state.precedents.map((precedent) => (
            <PrecedentCard key={precedent.id} precedent={precedent} />
          ))}
        </div>
      )
  }
}

const COULD_NOT_LOAD: UserMessage = {
  title: 'The server did not answer.',
  action: 'Reload the page to try again.',
}
