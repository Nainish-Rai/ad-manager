import type { ReactNode } from 'react'

import type { FdaLetterView } from '@/server/services/precedents'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { letterStateCopy } from './letter-states'
import { formatIssuedOn, PrecedentCard } from './precedent-card'
import { RunScraperForm } from './run-scraper-form'

/** Operators run the FDA scraper and see every stored letter with its state and extracted Precedents. */
export function FdaLettersScreen({
  state,
  retry,
}: {
  state: AsyncState<FdaLetterView[]>
  retry?: ReactNode
}) {
  const canRun = state.status !== 'denied' && state.status !== 'error'
  return (
    <Screen
      title="FDA letters"
      description="Warning and untitled letters scraped from fda.gov. Their quoted claims become Precedents on Findings and labeled eval examples."
    >
      {canRun ? <RunScraperForm /> : null}
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No FDA letters yet',
          detail: 'Run the scraper to fetch the newest telehealth warning letters and OPDP untitled letters.',
        }}
      >
        {(letters) => (
          <div className="flex flex-col gap-3">
            {letters.map((letter) => (
              <LetterRow key={letter.id} letter={letter} />
            ))}
          </div>
        )}
      </AsyncView>
    </Screen>
  )
}

function LetterRow({ letter }: { letter: FdaLetterView }) {
  const copy = letterStateCopy(letter)
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={copy.tone}>{copy.label}</Badge>
        <Badge variant="outline">
          {letter.source === 'fda_warning_letters' ? 'Warning letter' : 'Untitled letter'}
        </Badge>
        <a
          href={letter.url}
          target="_blank"
          rel="noreferrer"
          className="text-foreground font-medium underline-offset-2 hover:underline"
        >
          {letter.title}
        </a>
        <span className="text-muted-foreground text-sm">
          posted {formatIssuedOn(letter.publishedAt.toISOString().slice(0, 10))}
        </span>
      </div>
      {letter.summary ? <p className="text-muted-foreground text-sm">{letter.summary}</p> : null}
      {letter.state === 'extracted' ? (
        <LetterPrecedents letter={letter} />
      ) : (
        <p className="text-muted-foreground text-sm">{copy.detail}</p>
      )}
    </Card>
  )
}

function LetterPrecedents({ letter }: { letter: FdaLetterView }) {
  if (letter.precedents.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        This letter quotes no promotional wording in our taxonomy.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {letter.precedents.map((precedent) => (
        <PrecedentCard key={precedent.id} precedent={precedent} />
      ))}
      <p className="text-muted-foreground text-xs">
        {letter.precedents.some((precedent) => precedent.ruleId === null)
          ? 'Some quotes match no Rule yet; they link when a Rule with their violation type is seeded.'
          : 'Every quote is linked to a Rule.'}
      </p>
    </div>
  )
}
