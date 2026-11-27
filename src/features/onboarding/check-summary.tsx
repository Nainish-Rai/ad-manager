import type { CheckSource, OnboardingCheck, OnboardingFinding } from '@/server/services/onboarding'
import { Card } from '@/ui/card'

import { CheckFindings, FindingList, VerdictPerLayer, type FindingSlots } from '../findings'
import { PrecedentCard } from '../precedents/precedent-card'

const SPAN_LABELS: Record<string, string> = {
  homepage_text: 'Homepage text',
  primaryText: 'Primary text',
  page_source: 'Page source',
}

/** Precedents under each Finding (#35). Rewrites (#13) slot in beside them once that slice lands. */
const slots: FindingSlots<OnboardingFinding> = {
  // Only the label: the homepage text is too long to show around each span.
  sourceFor: (finding) => ({ label: SPAN_LABELS[finding.span.field] ?? finding.span.field, text: '' }),
  renderFooter: (finding) =>
    finding.precedents.length > 0 ? (
      <div className="flex flex-col gap-2">
        {finding.precedents.map((precedent) => (
          <PrecedentCard key={precedent.id} precedent={precedent} />
        ))}
      </div>
    ) : null,
}

/** One Check: where the text came from, the Verdict per Layer, then coverage and Findings. */
export function CheckSummary({ check, source }: { check: OnboardingCheck; source: CheckSource }) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-muted-foreground text-sm">{sourceLine(source)}</p>
        <VerdictPerLayer verdicts={check.verdicts} overall={check.overallVerdict} />
      </Card>
      <CheckFindings
        findings={check.findings}
        coverage={check.coverage}
        completeness={check.completeness}
        {...slots}
      />
    </div>
  )
}

/** Findings without the Check around them, for the ones a re-check added. */
export function NewFindings({ findings }: { findings: readonly OnboardingFinding[] }) {
  return <FindingList findings={findings} {...slots} />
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
