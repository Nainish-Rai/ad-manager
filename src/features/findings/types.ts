import type { CheckerCoverage } from '@/server/compliance'
import type { FindingSpan } from '@/server/compliance/types'
import type { FindingState } from '@/server/domain/states'
import type { CheckCompleteness, Layer, Severity } from '@/server/domain/verdict'

/**
 * What the shared Findings UI renders. Any read model with these fields fits: the ads editor's full and
 * Quick Check results, the review screen, onboarding's sample Check.
 */
export type FindingCardData = {
  id: string
  ruleId: string
  layer: Layer
  severity: Severity
  /** Severity after the low-confidence rule; the badge shows this one. */
  displaySeverity: Severity
  confidence: number
  span: FindingSpan
  citation: string
  message: string
  /** Absent for Quick Check Findings, which are never stored. */
  state?: FindingState
}

/** The text a Finding's span points into, so the card can highlight it in place. */
export type SpanSource = { label: string; text: string }

export type CoverageSummary = { coverage: readonly CheckerCoverage[]; completeness: CheckCompleteness }
