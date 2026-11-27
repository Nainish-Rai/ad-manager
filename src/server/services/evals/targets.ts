/** Eval-set sizes and list filters. Kept free of I/O so screens and client components can import them. */

export const VIOLATIVE_TARGET = 100
export const COMPLIANT_TARGET = 50
export const OWNER_SAMPLE_SHARE = 0.2

export const LABELING_FILTERS = [
  'all',
  'unreviewed',
  'queued',
  'low_confidence',
  'violative',
  'compliant',
  'failed',
  'rejected',
] as const
export type LabelingFilter = (typeof LABELING_FILTERS)[number]
