import type { ReactNode } from 'react'

import { Card } from '@/ui/card'

import { CoverageNote } from './coverage-note'
import { FindingCard } from './finding-card'
import type { CoverageSummary, FindingCardData, SpanSource } from './types'

export type FindingSlots<F extends FindingCardData> = {
  sourceFor?: (finding: F) => SpanSource | undefined
  renderActions?: (finding: F) => ReactNode
  renderBody?: (finding: F) => ReactNode
  renderFooter?: (finding: F) => ReactNode
}

export function FindingList<F extends FindingCardData>({
  findings,
  sourceFor,
  renderActions,
  renderBody,
  renderFooter,
}: { findings: readonly F[] } & FindingSlots<F>) {
  return (
    <ul className="flex flex-col gap-3">
      {findings.map((finding) => (
        <li key={finding.id}>
          <FindingCard
            finding={finding}
            source={sourceFor?.(finding)}
            actions={renderActions?.(finding)}
            footer={renderFooter?.(finding)}
          >
            {renderBody?.(finding)}
          </FindingCard>
        </li>
      ))}
    </ul>
  )
}

/**
 * A Check's Findings with its coverage. No Findings reads as clean only when every check ran; skipped or
 * failed checks say so instead (#2: empty vs clean vs unknown must look different).
 */
export function CheckFindings<F extends FindingCardData>({
  findings,
  coverage,
  completeness,
  ...slots
}: { findings: readonly F[] } & CoverageSummary & FindingSlots<F>) {
  return (
    <div className="flex flex-col gap-3">
      <CoverageNote coverage={coverage} />
      {findings.length > 0 ? (
        <FindingList findings={findings} {...slots} />
      ) : (
        <Card className="text-muted-foreground px-4 py-3">
          {noFindingsCopy(completeness, coverage.length)}
        </Card>
      )}
    </div>
  )
}

function noFindingsCopy(completeness: CoverageSummary['completeness'], checkCount: number): string {
  if (checkCount === 0) return 'No Findings, but no checks ran. This is not a clean result.'
  switch (completeness) {
    case 'complete':
      return 'No Findings. Every check ran.'
    case 'with_skipped_checks':
      return 'No Findings in the checks that ran. Some checks were skipped.'
    case 'incomplete':
      return 'No Findings from the checks that finished, but some failed. This is not a clean result.'
  }
}
