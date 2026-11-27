import type { CheckVerdict, Layer, Severity, Verdict } from '@/server/domain/verdict'
import { Badge } from '@/ui/badge'

import { LAYER_LABELS, SEVERITY_LABELS, VERDICT_LABELS } from './labels'

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { label, tone } = SEVERITY_LABELS[severity]
  return <Badge variant={tone}>{label}</Badge>
}

export function LayerBadge({ layer }: { layer: Layer }) {
  return <Badge variant="outline">{LAYER_LABELS[layer]}</Badge>
}

export function VerdictBadge({ verdict }: { verdict: CheckVerdict }) {
  const { label, tone } = VERDICT_LABELS[verdict]
  return <Badge variant={tone}>{label}</Badge>
}

/** The Verdict per Layer and the overall (worse) Verdict, as one block. */
export function VerdictPerLayer({
  verdicts,
  overall,
}: {
  verdicts: Record<Layer, Verdict>
  overall: CheckVerdict
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
      <dt className="text-muted-foreground">Overall</dt>
      <dd>
        <VerdictBadge verdict={overall} />
      </dd>
      {(Object.keys(LAYER_LABELS) as Layer[]).map((layer) => (
        <div key={layer} className="contents">
          <dt className="text-muted-foreground">{LAYER_LABELS[layer]}</dt>
          <dd>
            <VerdictBadge verdict={verdicts[layer]} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
