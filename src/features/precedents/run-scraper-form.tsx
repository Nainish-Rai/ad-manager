'use client'

import { useActionState } from 'react'

import type { IngestReport } from '@/server/services/precedents'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { Notice } from '../shared/notice'
import { linkPrecedentsAction, scrapeFdaLettersAction, type ScrapeState } from './actions'
import { OUTCOME_COPY } from './letter-states'

const SELECT_CLASS = 'bg-background text-foreground h-9 rounded-lg border px-2 text-sm'

/** Operator-only manual run of the FDA scraper, and the run's per-letter report. */
export function RunScraperForm() {
  const [scrape, scrapeAction, scraping] = useActionState(scrapeFdaLettersAction, { status: 'idle' })
  const [link, linkAction, linking] = useActionState(linkPrecedentsAction, { status: 'idle' })
  return (
    <Card className="flex flex-col gap-4 px-4 py-4">
      <form action={scrapeAction} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Source
          <select name="source" className={SELECT_CLASS} defaultValue="fda_warning_letters">
            <option value="fda_warning_letters">FDA warning letters (telehealth)</option>
            <option value="opdp_untitled_letters">OPDP untitled letters</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Letters
          <select name="limit" className={SELECT_CLASS} defaultValue="10">
            <option value="5">5 newest</option>
            <option value="10">10 newest</option>
            <option value="30">30 newest</option>
          </select>
        </label>
        <Button type="submit" size="default" loading={scraping} disabled={scraping || linking}>
          {scraping ? 'Running…' : 'Run scraper'}
        </Button>
      </form>
      <form action={linkAction}>
        <Button
          type="submit"
          size="default"
          variant="outline"
          loading={linking}
          disabled={scraping || linking}
        >
          Link Precedents to Rules
        </Button>
      </form>
      {scraping ? (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Fetching and extracting letters. Each letter takes up to a minute; keep this tab open.
        </p>
      ) : null}
      <RunResult state={scrape} />
      <RunResult state={link} />
    </Card>
  )
}

function RunResult({ state }: { state: ScrapeState }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'error':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      )
    case 'linked':
      return (
        <Notice tone="info">
          {state.linked === 0
            ? 'No unlinked Precedent matched a Rule. Rules opt in through violation types or lexicon phrases.'
            : `${state.linked} Precedents linked to Rules.`}
        </Notice>
      )
    case 'done':
      return <RunReport report={state.report} />
  }
}

function RunReport({ report }: { report: IngestReport }) {
  if (report.letters.length === 0) {
    return <Notice tone="info">The listing had no letters in range. Nothing new to read.</Notice>
  }
  const precedents = report.letters.reduce(
    (total, letter) => total + (letter.outcome.status === 'extracted' ? letter.outcome.precedents : 0),
    0,
  )
  return (
    <div className="flex flex-col gap-2" role="status">
      <p className="text-foreground text-sm">
        Read {report.letters.length} of {report.listed} listed letters; stored {precedents} Precedents.
      </p>
      <ul className="flex flex-col gap-1.5">
        {report.letters.map((letter, index) => {
          const copy = OUTCOME_COPY[letter.outcome.status]
          return (
            <li key={`${letter.label}-${index}`} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={copy.tone}>{copy.label}</Badge>
              {letter.url ? (
                <a
                  href={letter.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {letter.label}
                </a>
              ) : (
                <span>{letter.label}</span>
              )}
              <span className="text-muted-foreground">{copy.detail}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
