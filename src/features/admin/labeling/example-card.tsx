'use client'

import { useActionState, useState } from 'react'

import { LAYERS, SEVERITIES } from '@/server/domain/verdict'
import { VIOLATION_TYPE_LABELS, VIOLATION_TYPES, type ViolationType } from '@/server/domain/violation-types'
import type { EvalExampleView, EvalLabel } from '@/server/services/evals'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { messages } from '../../shared/messages'
import {
  acceptEvalExampleAction,
  fixEvalExampleAction,
  rejectEvalExampleAction,
  retryPrelabelAction,
} from './actions'
import { ActionResult } from './board-controls'
import { PRELABEL_COPY, QUEUE_LABELS, REVIEW_COPY } from './labeling-copy'

const SELECT_CLASS = 'bg-background text-foreground h-9 rounded-lg border px-2 text-sm'

/** One example: the quoted text, its source letter, the AI label and the reviewer's decision. */
export function ExampleCard({ example }: { example: EvalExampleView }) {
  const [editing, setEditing] = useState(false)
  const review = REVIEW_COPY[example.review.status]
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={review.tone}>{review.label}</Badge>
        <Badge variant="outline">
          {example.origin === 'letter_quote' ? 'Letter quote' : 'Compliant rewrite'}
        </Badge>
        {example.ownerQueue !== 'not_queued' ? (
          <Badge variant="warning">{QUEUE_LABELS[example.ownerQueue]}</Badge>
        ) : null}
      </div>
      <ExampleText example={example} />
      <p className="text-muted-foreground text-sm">
        Source:{' '}
        <a
          href={example.letter.url}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {example.letter.company}
        </a>
        , {example.letter.issuedOn}. Letter cited:{' '}
        {example.letter.violationTypes.map((type) => typeLabel(type)).join(', ')}.
      </p>
      <AiLabel example={example} />
      <ReviewLine example={example} />
      {editing ? (
        <FixForm example={example} onDone={() => setEditing(false)} />
      ) : (
        <Actions example={example} onFix={() => setEditing(true)} />
      )}
    </Card>
  )
}

function ExampleText({ example }: { example: EvalExampleView }) {
  if (example.origin === 'letter_quote')
    return <blockquote className="text-foreground border-l-2 pl-3">“{example.text}”</blockquote>
  return (
    <div className="flex flex-col gap-1">
      {example.text ? (
        <blockquote className="text-foreground border-l-2 pl-3">“{example.text}”</blockquote>
      ) : (
        <p className="text-muted-foreground text-sm">The compliant rewrite has not been written yet.</p>
      )}
      <p className="text-muted-foreground text-sm">
        Rewritten from the violative quote: “{example.counterpartText}”
      </p>
    </div>
  )
}

function AiLabel({ example }: { example: EvalExampleView }) {
  const { prelabel } = example
  if (prelabel.status !== 'labeled') {
    const copy = PRELABEL_COPY[prelabel.status]
    const detail = prelabel.status === 'failed' ? messages.ai[prelabel.reason].title : copy.detail
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={copy.tone}>{copy.label}</Badge>
        <span className="text-muted-foreground">{detail}</span>
      </div>
    )
  }
  return (
    <div className="bg-muted/40 flex flex-col gap-1 rounded-lg px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">AI label</span>
        <LabelBadges label={prelabel.label} proposed />
        <Badge variant={prelabel.lowConfidence ? 'warning' : 'secondary'}>
          {Math.round(prelabel.confidence * 100)}% confidence{prelabel.lowConfidence ? ' (low)' : ''}
        </Badge>
      </div>
      {prelabel.rationale ? <p className="text-muted-foreground">{prelabel.rationale}</p> : null}
    </div>
  )
}

function LabelBadges({ label, proposed = false }: { label: EvalLabel; proposed?: boolean }) {
  if (label.kind === 'compliant')
    return <Badge variant="success">{proposed ? 'Proposed compliant' : 'Compliant'}</Badge>
  return (
    <>
      <Badge variant="destructive">{VIOLATION_TYPE_LABELS[label.violationType]}</Badge>
      <Badge variant="outline">{label.severity}</Badge>
      <Badge variant="outline">{label.layer === 'regulatory' ? 'Regulatory' : 'Platform'}</Badge>
    </>
  )
}

function ReviewLine({ example }: { example: EvalExampleView }) {
  const { review } = example
  switch (review.status) {
    case 'unreviewed':
      return null
    case 'rejected':
      return (
        <p className="text-muted-foreground text-sm">
          Rejected by {review.reviewer} on {formatTime(review.reviewedAt)}
          {review.note ? `: ${review.note}` : '.'}
        </p>
      )
    case 'accepted':
    case 'fixed':
      return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {review.status === 'fixed' ? 'Fixed' : review.kind === 'bulk' ? 'Bulk-accepted' : 'Accepted'} by{' '}
            {review.reviewer} on {formatTime(review.reviewedAt)}:
          </span>
          <LabelBadges label={review.label} />
          {review.note ? <span className="text-muted-foreground">{review.note}</span> : null}
        </div>
      )
  }
}

function Actions({ example, onFix }: { example: EvalExampleView; onFix: () => void }) {
  const [accepted, acceptAction, accepting] = useActionState(acceptEvalExampleAction, { status: 'idle' })
  const [rejected, rejectAction, rejecting] = useActionState(rejectEvalExampleAction, { status: 'idle' })
  const [retried, retryAction, retrying] = useActionState(retryPrelabelAction, { status: 'idle' })
  const busy = accepting || rejecting || retrying
  const canRetry = example.prelabel.status === 'failed' || example.prelabel.status === 'interrupted'
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <form action={acceptAction}>
          <VersionFields example={example} />
          <Button
            type="submit"
            size="sm"
            loading={accepting}
            disabled={busy || example.prelabel.status !== 'labeled'}
          >
            Accept
          </Button>
        </form>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || example.text === ''}
          onClick={onFix}
        >
          Fix
        </Button>
        <form action={rejectAction}>
          <VersionFields example={example} />
          <Button type="submit" size="sm" variant="outline" loading={rejecting} disabled={busy}>
            Reject
          </Button>
        </form>
        {canRetry ? (
          <form action={retryAction}>
            <input type="hidden" name="id" value={example.id} />
            <Button type="submit" size="sm" variant="outline" loading={retrying} disabled={busy}>
              Retry pre-label
            </Button>
          </form>
        ) : null}
      </div>
      <ActionResult state={accepted} />
      <ActionResult state={rejected} />
      <ActionResult state={retried} />
    </div>
  )
}

function FixForm({ example, onDone }: { example: EvalExampleView; onDone: () => void }) {
  const [state, action, saving] = useActionState(
    async (previous: Parameters<typeof fixEvalExampleAction>[0], formData: FormData) => {
      const next = await fixEvalExampleAction(previous, formData)
      if (next.status === 'done') onDone()
      return next
    },
    { status: 'idle' },
  )
  const initial = currentLabel(example)
  const [kind, setKind] = useState<EvalLabel['kind']>(initial.kind)
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border px-3 py-3">
      <VersionFields example={example} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Label
          <select
            name="label"
            className={SELECT_CLASS}
            value={kind}
            onChange={(event) => setKind(event.target.value as EvalLabel['kind'])}
          >
            <option value="violative">Violative</option>
            <option value="compliant">Compliant</option>
          </select>
        </label>
        {kind === 'violative' ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              Violation type
              <select
                name="violationType"
                className={SELECT_CLASS}
                defaultValue={initial.kind === 'violative' ? initial.violationType : defaultType(example)}
              >
                {VIOLATION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {VIOLATION_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Severity
              <select
                name="severity"
                className={SELECT_CLASS}
                defaultValue={initial.kind === 'violative' ? initial.severity : 'S2'}
              >
                {SEVERITIES.map((severity) => (
                  <option key={severity} value={severity}>
                    {severity}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Layer
              <select
                name="layer"
                className={SELECT_CLASS}
                defaultValue={initial.kind === 'violative' ? initial.layer : 'regulatory'}
              >
                {LAYERS.map((layer) => (
                  <option key={layer} value={layer}>
                    {layer === 'regulatory' ? 'Regulatory' : 'Platform'}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Note (optional)
        <input
          name="note"
          maxLength={500}
          className={`${SELECT_CLASS} px-3`}
          placeholder="Why the AI label was wrong"
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving} disabled={saving}>
          Save fix
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onDone}>
          Cancel
        </Button>
      </div>
      <ActionResult state={state} />
    </form>
  )
}

function VersionFields({ example }: { example: EvalExampleView }) {
  return (
    <>
      <input type="hidden" name="id" value={example.id} />
      <input type="hidden" name="expectedVersion" value={example.version} />
    </>
  )
}

/** The label a fix starts from: the reviewed label, else the AI label, else what the origin implies. */
function currentLabel(example: EvalExampleView): EvalLabel {
  if (example.review.status === 'accepted' || example.review.status === 'fixed') return example.review.label
  if (example.prelabel.status === 'labeled') return example.prelabel.label
  return example.origin === 'compliant_rewrite'
    ? { kind: 'compliant' }
    : { kind: 'violative', violationType: defaultType(example), severity: 'S2', layer: 'regulatory' }
}

function defaultType(example: EvalExampleView): ViolationType {
  const cited = example.letter.violationTypes.find((type): type is ViolationType =>
    (VIOLATION_TYPES as readonly string[]).includes(type),
  )
  return cited ?? 'unsubstantiated_efficacy'
}

function typeLabel(type: string): string {
  return (VIOLATION_TYPES as readonly string[]).includes(type)
    ? VIOLATION_TYPE_LABELS[type as ViolationType]
    : type
}

function formatTime(date: Date): string {
  return date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}
