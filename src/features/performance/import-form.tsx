'use client'

import { useActionState } from 'react'

import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { Notice } from '../shared/notice'
import { importPerformanceCsvAction, type ImportFormState } from './actions'

/** Upload a Meta Ads Manager or Google Ads ad-level report; the platform is recognized from its columns. */
export function ImportForm() {
  const [state, formAction, pending] = useActionState<ImportFormState, FormData>(importPerformanceCsvAction, {
    status: 'idle',
  })
  return (
    <Card className="p-5">
      <form action={formAction} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-foreground font-medium">Import a performance CSV</h2>
          <p className="text-muted-foreground text-sm">
            Export an ad-level report from Meta Ads Manager or Google Ads. Rows match your Ads by Ad ID or by
            the Ad name our export gave them.
          </p>
        </div>
        <ImportResult state={state} />
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="performance-file" className="sr-only">
            Performance CSV
          </label>
          <input
            id="performance-file"
            name="file"
            type="file"
            accept=".csv,text/csv,text/tab-separated-values"
            required
            disabled={pending}
            className="text-foreground file:border-input file:bg-background file:text-foreground text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:px-3 file:text-sm"
          />
          <Button type="submit" disabled={pending}>
            {pending ? <Spinner aria-hidden /> : null}
            {pending ? 'Importing…' : 'Import CSV'}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ImportResult({ state }: { state: ImportFormState }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'imported':
      return (
        <Notice tone={state.unmatchedRowCount > 0 ? 'warning' : 'info'}>
          <span className="font-medium">Imported {state.fileName}.</span> Metrics added to{' '}
          {plural(state.matchedAdCount, 'Ad')}
          {state.unmatchedRowCount > 0
            ? `; ${plural(state.unmatchedRowCount, 'row')} did not match and are listed below.`
            : '; every row matched.'}
        </Notice>
      )
    case 'error':
      return (
        <div role="alert">
          <Notice tone="destructive">
            <span className="font-medium">{state.message.title}</span> {state.message.action}
          </Notice>
        </div>
      )
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}
