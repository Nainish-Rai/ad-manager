import { VIOLATION_TYPE_LABELS } from '@/server/domain/violation-types'
import type { PrecedentView } from '@/server/services/precedents'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'

const KIND_LABELS: Record<PrecedentView['kind'], string> = {
  warning_letter: 'warning letter',
  untitled_letter: 'untitled letter',
  ftc_action: 'FTC action',
}

/** "FDA cited similar wording in <company> letter, <date>", with the quote and a link to the letter. */
export function PrecedentCard({ precedent }: { precedent: PrecedentView }) {
  const authority = precedent.kind === 'ftc_action' ? 'The FTC' : 'FDA'
  return (
    <Card className="flex flex-col gap-2 px-4 py-3">
      <p className="text-foreground text-sm">
        {authority} cited similar wording in{' '}
        <a
          href={precedent.url}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-2"
        >
          {precedent.company} {KIND_LABELS[precedent.kind]}
        </a>
        , {formatIssuedOn(precedent.issuedOn)}
      </p>
      <blockquote className="text-muted-foreground border-l-2 pl-3 text-sm">
        “{precedent.quotedText}”
      </blockquote>
      {precedent.violationType ? (
        <Badge variant="info">{VIOLATION_TYPE_LABELS[precedent.violationType]}</Badge>
      ) : null}
    </Card>
  )
}

/** The Precedents behind one Finding's Rule. The Findings screen passes its own async state. */
export function PrecedentList({ state }: { state: AsyncState<PrecedentView[]> }) {
  return (
    <AsyncView
      state={state}
      empty={{
        title: 'No letter has cited this wording yet',
        detail: 'When FDA cites similar wording in a warning or untitled letter, it appears here.',
      }}
    >
      {(rows) => (
        <div className="flex flex-col gap-2">
          {rows.map((precedent) => (
            <PrecedentCard key={precedent.id} precedent={precedent} />
          ))}
        </div>
      )}
    </AsyncView>
  )
}

export function formatIssuedOn(issuedOn: string): string {
  const date = new Date(`${issuedOn}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return issuedOn
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}
