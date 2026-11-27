import type { BadgeProps } from '@/ui/badge'
import type {
  EvalExampleView,
  LabelingFilter,
  OwnerQueueReason,
  SpotCheckState,
} from '@/server/services/evals'

type Tone = NonNullable<BadgeProps['variant']>

export const FILTER_LABELS: Record<LabelingFilter, string> = {
  all: 'All',
  unreviewed: 'Unreviewed',
  queued: 'Queued for owner',
  low_confidence: 'Low confidence',
  violative: 'Violative',
  compliant: 'Compliant',
  failed: 'Pre-label failed',
  rejected: 'Rejected',
}

export const QUEUE_LABELS: Record<OwnerQueueReason | 'not_queued', string> = {
  random_sample: 'Owner: random 20%',
  low_confidence: 'Owner: low confidence',
  compliant_counterpart: 'Owner: compliant rewrite',
  not_queued: '',
}

export const SPOT_CHECK_COPY: Record<SpotCheckState, { label: string; tone: Tone }> = {
  not_started: { label: 'Owner spot-check not started', tone: 'secondary' },
  in_progress: { label: 'Owner spot-check in progress', tone: 'warning' },
  complete: { label: 'Owner spot-check complete', tone: 'success' },
}

export const PRELABEL_COPY: Record<
  Exclude<EvalExampleView['prelabel']['status'], 'labeled'>,
  { label: string; detail: string; tone: Tone }
> = {
  pending: { label: 'Waiting for AI', detail: 'Queued for pre-labeling.', tone: 'secondary' },
  running: { label: 'Pre-labeling…', detail: 'The model is labeling this example.', tone: 'info' },
  interrupted: {
    label: 'Pre-label interrupted',
    detail: 'The server stopped while labeling this example. Retry it.',
    tone: 'warning',
  },
  failed: { label: 'Pre-label failed', detail: '', tone: 'destructive' },
}

export const REVIEW_COPY: Record<EvalExampleView['review']['status'], { label: string; tone: Tone }> = {
  unreviewed: { label: 'Unreviewed', tone: 'secondary' },
  accepted: { label: 'Accepted', tone: 'success' },
  fixed: { label: 'Fixed', tone: 'info' },
  rejected: { label: 'Rejected', tone: 'destructive' },
}
