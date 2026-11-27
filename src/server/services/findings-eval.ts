import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { FindingSpan } from '../compliance/types'
import type { Dismissible } from './findings'

/**
 * Each Dismissal becomes a labeled false positive for the compliance eval harness (#1, seam 2), in the same
 * shape as the FDA-letter examples (#7): the span the engine flagged, labeled `false_positive` for the Rule it
 * cited, with the Reviewer's reason. One file per Dismissal, keyed by its id, under `evals/dismissals/`.
 */

const EVAL_DIR = path.join(process.cwd(), 'evals/dismissals')

export type DismissalExample = {
  text: string
  label: 'false_positive'
  ruleId: string
  layer: string
  severity: string
  citation: string
  message: string
  reason: string
}

/**
 * The Dismissal is already committed when this runs, so a failed write is logged, never surfaced: the Reviewer's
 * decision stands and the eval set misses one example.
 */
export async function writeDismissalExample({
  finding,
  ad,
  dismissalId,
  reason,
}: Pick<Dismissible, 'finding' | 'ad'> & { dismissalId: string; reason: string }): Promise<void> {
  const span = finding.span as FindingSpan
  const example: DismissalExample = {
    text: span.text,
    label: 'false_positive',
    ruleId: finding.ruleId,
    layer: finding.layer,
    severity: finding.displaySeverity,
    citation: finding.citation,
    message: finding.message,
    reason,
  }
  const file = {
    source: {
      dedupeKey: `dismissal:${dismissalId}`,
      kind: 'reviewer_dismissal',
      findingId: finding.id,
      dismissedOn: new Date().toISOString().slice(0, 10),
    },
    channel: ad.channel,
    field: span.field,
    spanSource: span.source,
    examples: [example],
  }
  try {
    await mkdir(EVAL_DIR, { recursive: true })
    await writeFile(
      path.join(EVAL_DIR, `dismissal-${dismissalId}.json`),
      `${JSON.stringify(file, null, 2)}\n`,
    )
  } catch (error) {
    console.error(`Could not write the eval example for Dismissal ${dismissalId}`, error)
  }
}
