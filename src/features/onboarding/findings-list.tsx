import type { OnboardingFinding } from '@/server/services/onboarding'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

/**
 * A small Findings list for onboarding only. The Findings screen (#5) owns the full Finding view; swap this
 * for its components once they land.
 */
export function FindingsList({ findings }: { findings: readonly OnboardingFinding[] }) {
  const ordered = [...findings].sort((a, b) => a.severity.localeCompare(b.severity))
  return (
    <ul className="flex flex-col gap-3">
      {ordered.map((finding) => (
        <li key={finding.id}>
          <FindingCard finding={finding} />
        </li>
      ))}
    </ul>
  )
}

const SEVERITY_LABELS = { S1: 'S1 Blocker', S2: 'S2 High', S3: 'S3 Medium', S4: 'S4 Info' } as const
const SEVERITY_TONES = { S1: 'destructive', S2: 'warning', S3: 'warning', S4: 'secondary' } as const
const LAYER_LABELS = { regulatory: 'Regulatory', platform: 'Platform' } as const
const PRECEDENT_LABELS = {
  warning_letter: 'FDA warning letter',
  untitled_letter: 'FDA untitled letter',
  ftc_action: 'FTC action',
} as const

function FindingCard({ finding }: { finding: OnboardingFinding }) {
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={SEVERITY_TONES[finding.severity]}>{SEVERITY_LABELS[finding.severity]}</Badge>
        <Badge variant="outline">{LAYER_LABELS[finding.layer]}</Badge>
        <span className="text-foreground text-sm font-medium">{finding.ruleTitle}</span>
      </div>
      {finding.quote ? (
        <blockquote className="border-border text-foreground border-l-2 pl-3 text-sm">
          “{finding.quote}”
        </blockquote>
      ) : null}
      <p className="text-muted-foreground text-sm">{finding.message}</p>
      <p className="text-muted-foreground text-xs">Source: {finding.citation}</p>
      {finding.precedents.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-foreground text-xs font-medium">Precedents</p>
          <ul className="flex flex-col gap-1">
            {finding.precedents.map((precedent) => (
              <li key={precedent.url} className="text-muted-foreground text-xs">
                <a href={precedent.url} className="text-foreground underline underline-offset-4">
                  {PRECEDENT_LABELS[precedent.kind]} to {precedent.company}
                </a>{' '}
                ({precedent.issuedOn}): “{precedent.quotedText}”
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  )
}
