'use client'

import { useActionState } from 'react'

import type { Severity } from '@/server/domain/verdict'
import type { ClaimMatchView } from '@/server/services/claims'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Notice } from '../shared/notice'
import { previewAdClaimsAction, type PreviewState } from './actions'
import { TextAreaField } from './controls'

type Preview = { matches: readonly ClaimMatchView[] } | { skipped: true }

/** Paste ad text and see each Claim matched to the Approved Claim and source page that supports it. */
export function ClaimsPreview({ brandId }: { brandId: string }) {
  const [state, action, pending] = useActionState(previewAdClaimsAction, { status: 'idle' })
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="brandId" value={brandId} />
        <TextAreaField
          label="Ad text"
          id="preview-text"
          name="text"
          required
          maxLength={5000}
          placeholder="Lose up to 20% of your body weight in 3 months with our doctor-prescribed plan."
        />
        <div>
          <Button type="submit" variant="outline" loading={pending} disabled={pending}>
            Check Claims
          </Button>
        </div>
      </form>
      <AsyncView
        state={asyncStateOf(state, pending)}
        empty={{
          title: 'No Claims found in this text',
          detail: 'Nothing here needs substantiation, such as a result, number or safety statement.',
        }}
        idle={
          <p className="text-muted-foreground text-sm">
            Results show here: matched, partly matched or unsubstantiated.
          </p>
        }
      >
        {(preview) =>
          'skipped' in preview ? (
            <Notice tone="warning">
              <span className="font-medium">Claim check skipped:</span> this Brand has no Approved Claims yet.
              Add one above so Claims can be matched.
            </Notice>
          ) : (
            <ul className="flex flex-col gap-3">
              {preview.matches.map((match, index) => (
                <li key={index}>
                  <ClaimMatchCard match={match} />
                </li>
              ))}
            </ul>
          )
        }
      </AsyncView>
    </div>
  )
}

function asyncStateOf(state: PreviewState, pending: boolean): AsyncState<Preview> {
  if (pending) return { status: 'loading' }
  switch (state.status) {
    case 'idle':
      return { status: 'idle' }
    case 'error':
      return { status: 'error', message: state.message }
    case 'done':
      switch (state.preview.status) {
        case 'skipped':
          return { status: 'success', data: { skipped: true } }
        case 'checked':
          return state.preview.matches.length === 0
            ? { status: 'empty' }
            : { status: 'success', data: { matches: state.preview.matches } }
      }
  }
}

function ClaimMatchCard({ match }: { match: ClaimMatchView }) {
  return (
    <Card className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <MatchBadge match={match} />
        <Badge variant="outline">{match.claim.type}</Badge>
        <p className="text-foreground">“{match.claim.text}”</p>
      </div>
      <MatchDetail match={match} />
      {match.finding.status === 'raised' ? (
        <p className="text-muted-foreground text-sm">{match.finding.message}</p>
      ) : null}
    </Card>
  )
}

function MatchBadge({ match }: { match: ClaimMatchView }) {
  switch (match.status) {
    case 'matched':
      return <Badge variant="success">Matched</Badge>
    case 'partially_matched':
      return <Badge variant={toneFor(match.finding)}>Partly matched{severitySuffix(match.finding)}</Badge>
    case 'unmatched':
      return <Badge variant={toneFor(match.finding)}>Unsubstantiated{severitySuffix(match.finding)}</Badge>
  }
}

const SEVERITY_TONES: Record<Severity, 'destructive' | 'warning' | 'secondary'> = {
  S1: 'destructive',
  S2: 'destructive',
  S3: 'warning',
  S4: 'secondary',
}

function toneFor(finding: ClaimMatchView['finding']) {
  return finding.status === 'raised' ? SEVERITY_TONES[finding.severity] : 'secondary'
}

function severitySuffix(finding: ClaimMatchView['finding']): string {
  return finding.status === 'raised' ? ` · ${finding.severity}` : ''
}

function MatchDetail({ match }: { match: ClaimMatchView }) {
  switch (match.status) {
    case 'matched':
    case 'partially_matched':
      return (
        <div className="text-sm">
          <p className="text-muted-foreground">
            {match.status === 'matched' ? 'Supported by' : 'Closest support'}:{' '}
            <span className="text-foreground">“{match.approvedClaim.text}”</span>
          </p>
          <p className="text-muted-foreground">
            Source: {match.approvedClaim.sourceDocumentTitle ?? 'source document'}, page{' '}
            {match.approvedClaim.sourcePage}
          </p>
          {match.status === 'partially_matched' ? (
            <p className="text-muted-foreground">
              Not supported: <span className="text-foreground">“{match.unsupportedPart}”</span>
            </p>
          ) : null}
        </div>
      )
    case 'unmatched':
      return <p className="text-muted-foreground text-sm">{match.rationale}</p>
  }
}
