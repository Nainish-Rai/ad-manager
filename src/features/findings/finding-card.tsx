import type { ReactNode } from 'react'

import type { Severity } from '@/server/domain/verdict'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { cn } from '@/ui/utils'

import { LayerBadge, SeverityBadge } from './badges'
import { FINDING_STATE_LABELS } from './labels'
import type { FindingCardData, SpanSource } from './types'

export type FindingCardProps = {
  finding: FindingCardData
  /** The field text the span points into; without it only the span itself is shown. */
  source?: SpanSource
  /** Slot beside the badges: Dismiss (#15), Apply Rewrite (#13). */
  actions?: ReactNode
  /** Slot under the message: a Justification input, Rewrite suggestions. */
  children?: ReactNode
  /** Slot at the bottom: Precedent cards (#12). */
  footer?: ReactNode
}

/** One Finding: Severity, Layer, the highlighted span, the Rule's citation and what to change. */
export function FindingCard({ finding, source, actions, children, footer }: FindingCardProps) {
  const lowConfidence = finding.displaySeverity !== finding.severity
  return (
    <Card className="flex flex-col gap-3 p-4" data-finding-id={finding.id}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={finding.displaySeverity} />
        <LayerBadge layer={finding.layer} />
        {finding.state && finding.state !== 'open' ? (
          <Badge variant="secondary">{FINDING_STATE_LABELS[finding.state]}</Badge>
        ) : null}
        {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
      </div>
      <p className="text-foreground">{finding.message}</p>
      <SpanQuote finding={finding} source={source} />
      <p className="text-muted-foreground text-xs">
        {finding.citation}
        {' · '}
        {Math.round(finding.confidence * 100)}% confidence
        {lowConfidence ? ` · shown as S4 because confidence is low (engine said ${finding.severity})` : ''}
      </p>
      {children}
      {footer}
    </Card>
  )
}

const HIGHLIGHT: Record<Severity, string> = {
  S1: 'bg-(--fail-tint)',
  S2: 'bg-(--warn-tint)',
  S3: 'bg-(--warn-tint)',
  S4: 'bg-muted',
}

function SpanQuote({ finding, source }: { finding: FindingCardData; source?: SpanSource }) {
  const { span } = finding
  const mark = (
    <mark className={cn('text-foreground rounded-sm px-0.5', HIGHLIGHT[finding.displaySeverity])}>
      {span.text}
    </mark>
  )
  const inPlace = source && source.text.slice(span.start, span.end) === span.text
  return (
    <figure className="bg-muted/60 flex flex-col gap-1 rounded-lg px-3 py-2">
      <figcaption className="text-muted-foreground text-xs">{source?.label ?? span.field}</figcaption>
      <blockquote className="text-foreground whitespace-pre-wrap">
        {inPlace ? (
          <>
            {source.text.slice(0, span.start)}
            {mark}
            {source.text.slice(span.end)}
          </>
        ) : (
          mark
        )}
      </blockquote>
    </figure>
  )
}
