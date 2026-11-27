import type { ReactNode } from 'react'

import { Card } from '@/ui/card'
import { Skeleton } from '@/ui/skeleton'
import { Spinner } from '@/ui/spinner'

import type { UserMessage } from './messages'
import { Notice } from './notice'

/**
 * Every async screen state (#2, section 4). Screens build one of these and render it with `AsyncView`,
 * so no screen can forget empty, stale, partial, error or denied.
 */
export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'streaming'; data: T }
  | { status: 'empty' }
  | { status: 'success'; data: T }
  | { status: 'partial'; data: T; gaps: readonly string[] }
  | { status: 'stale'; data: T; reason: string }
  | { status: 'error'; message: UserMessage }
  | { status: 'denied'; message: UserMessage }

export type EmptyCopy = { title: string; detail: string; action?: ReactNode }

type AsyncViewProps<T> = {
  state: AsyncState<T>
  empty: EmptyCopy
  children: (data: T) => ReactNode
  /** Shown before anything was asked for, such as a form waiting for input. */
  idle?: ReactNode
  /** A control that retries, such as a form with a submit button. */
  retry?: ReactNode
}

export function AsyncView<T>({ state, empty, children, idle, retry }: AsyncViewProps<T>) {
  switch (state.status) {
    case 'idle':
      return idle ?? null
    case 'loading':
      return <LoadingState />
    case 'streaming':
      return (
        <div className="flex flex-col gap-3" aria-busy>
          <p className="text-muted-foreground flex items-center gap-2">
            <Spinner aria-hidden /> Working…
          </p>
          {children(state.data)}
        </div>
      )
    case 'empty':
      return <EmptyState copy={empty} />
    case 'success':
      return children(state.data)
    case 'partial':
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="warning">Some checks did not run: {state.gaps.join(', ')}.</Notice>
          {children(state.data)}
        </div>
      )
    case 'stale':
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="info">This may be out of date: {state.reason}.</Notice>
          {children(state.data)}
        </div>
      )
    case 'error':
      return <MessageState message={state.message} tone="destructive" action={retry} />
    case 'denied':
      return <MessageState message={state.message} tone="warning" />
  }
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-3" aria-busy aria-label="Loading">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

export function EmptyState({ copy }: { copy: EmptyCopy }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <h2 className="text-foreground text-base font-medium">{copy.title}</h2>
      <p className="text-muted-foreground max-w-md">{copy.detail}</p>
      {copy.action ? <div className="mt-3">{copy.action}</div> : null}
    </Card>
  )
}

function MessageState({
  message,
  tone,
  action,
}: {
  message: UserMessage
  tone: 'destructive' | 'warning'
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3" role={tone === 'destructive' ? 'alert' : 'status'}>
      <Notice tone={tone}>
        <span className="font-medium">{message.title}</span> {message.action}
      </Notice>
      {action}
    </div>
  )
}
