import type { CheckerCoverage } from '@/server/compliance'
import type { CheckSource, OnboardingCheck } from '@/server/services/onboarding'
import type { Verdict } from '@/server/domain/verdict'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { profileCheckLabels } from '../settings/copy'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { FindingsList } from './findings-list'

const VERDICT_LABELS: Record<Verdict, string> = {
  compliant_review_pending: 'Compliant — review pending',
  non_compliant: 'Non-compliant',
  blocked: 'Blocked',
}
const VERDICT_TONES = {
  compliant_review_pending: 'success',
  non_compliant: 'warning',
  blocked: 'destructive',
} as const

/** What each checker looks at, as the coverage list names it. */
const CHECKER_LABELS: Record<string, string> = {
  lexicon: 'Wording lists',
  llm_judge: 'AI judge',
  'destination-pixels': 'Tracking pixels',
  ...profileCheckLabels,
}

/** One Check: where the text came from, the Verdict per Layer, coverage and the Findings. */
export function CheckSummary({ check, source }: { check: OnboardingCheck; source?: CheckSource }) {
  const gaps = check.coverage.filter((entry) => entry.status !== 'ran')
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        {source ? <p className="text-muted-foreground text-sm">{sourceLine(source)}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <VerdictBadge layer="Regulatory" verdict={check.verdicts.regulatory} />
          <VerdictBadge layer="Platform" verdict={check.verdicts.platform} />
        </div>
        <CoverageLine coverage={check.coverage} />
      </Card>
      {check.completeness === 'incomplete' ? (
        <Notice tone="destructive">
          A check failed, so this result is incomplete and is not a Verdict. Run it again to finish.
        </Notice>
      ) : null}
      <GapNotes gaps={gaps} />
      <FindingsOrEmpty check={check} />
    </div>
  )
}

function VerdictBadge({ layer, verdict }: { layer: string; verdict: Verdict }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{layer}</span>
      <Badge variant={VERDICT_TONES[verdict]}>{VERDICT_LABELS[verdict]}</Badge>
    </span>
  )
}

function CoverageLine({ coverage }: { coverage: readonly CheckerCoverage[] }) {
  const ran = coverage.filter((entry) => entry.status === 'ran').length
  return (
    <p className="text-muted-foreground text-sm">
      {ran} of {coverage.length} checks ran.
    </p>
  )
}

/** One note per distinct skip or failure reason, from the coverage message map. */
function GapNotes({ gaps }: { gaps: readonly CheckerCoverage[] }) {
  const reasons = [...new Set(gaps.flatMap((entry) => (entry.status === 'ran' ? [] : [entry.reason])))]
  if (reasons.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {reasons.map((reason) => {
        const message = messages.coverage[reason]
        const names = gaps
          .filter((entry) => entry.status !== 'ran' && entry.reason === reason)
          .map((entry) => CHECKER_LABELS[entry.checkerId] ?? entry.checkerId)
        return (
          <Notice key={reason} tone="info">
            <span className="font-medium">{message.title}</span> {message.action}{' '}
            <span className="text-muted-foreground">({names.join('; ')})</span>
          </Notice>
        )
      })}
    </div>
  )
}

/** "No Findings" reads as clean only when every check ran (#2, section 4). */
function FindingsOrEmpty({ check }: { check: OnboardingCheck }) {
  if (check.findings.length > 0) return <FindingsList findings={check.findings} />
  switch (check.completeness) {
    case 'complete':
      return (
        <Card className="p-4 text-sm">
          <p className="text-foreground font-medium">No Findings, and every check ran.</p>
          <p className="text-muted-foreground">Against today&apos;s Rule Packs. A Reviewer still decides.</p>
        </Card>
      )
    case 'with_skipped_checks':
    case 'incomplete':
      return (
        <Card className="p-4 text-sm">
          <p className="text-foreground font-medium">No Findings from the checks that ran.</p>
          <p className="text-muted-foreground">
            Some checks did not run (see above), so this is not a clean result yet.
          </p>
        </Card>
      )
  }
}

function sourceLine(source: CheckSource): string {
  switch (source.kind) {
    case 'homepage':
      return `Checked the text and tracking pixels on ${source.url}.`
    case 'pasted_ad':
      return 'Checked the ad text you pasted.'
    case 'sample_ad':
      return 'Checked the sample GLP-1 ad.'
  }
}
