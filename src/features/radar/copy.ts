import type { BadgeProps } from '@/ui/badge'
import type { IngestFeedView, IngestRunView, RegulatorySource } from '@/server/services/radar'

type Tone = NonNullable<BadgeProps['variant']>

export const SOURCE_LABELS: Record<RegulatorySource, string> = {
  federal_register: 'Federal Register',
  fda_rss: 'FDA release',
  ftc_rss: 'FTC release',
  fda_warning_letters: 'FDA warning letter',
  opdp_untitled_letters: 'OPDP untitled letter',
}

export const RUN_STATE_COPY: Record<IngestRunView['state'], { label: string; tone: Tone }> = {
  running: { label: 'Running', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  completed_with_failures: { label: 'Some sources failed', tone: 'warning' },
  failed: { label: 'Failed', tone: 'destructive' },
  interrupted: { label: 'Interrupted', tone: 'warning' },
}

export const TRIGGER_LABELS: Record<IngestRunView['trigger'], string> = {
  manual: 'run by hand',
  schedule: 'daily schedule',
  script: 'ingest script',
}

/** One feed's line in the run report. */
export function feedOutcomeCopy(feed: IngestFeedView): { label: string; detail: string; tone: Tone } {
  switch (feed.outcome.status) {
    case 'failed':
      return {
        label: 'Failed',
        tone: 'destructive',
        detail:
          feed.outcome.reason === 'source_unreachable'
            ? 'Could not be reached (blocked, throttled or down); the next run tries again.'
            : 'Answered in a format we no longer recognize; nothing was stored from it.',
      }
    case 'ok': {
      const { added, duplicates, failed, notModified } = feed.outcome
      if (notModified)
        return { label: 'Unchanged', tone: 'secondary', detail: 'Not modified since the last run.' }
      const parts = [`${added} new`, `${duplicates} already stored`]
      if (failed > 0) parts.push(`${failed} could not be read`)
      return {
        label: added > 0 ? 'New updates' : 'Nothing new',
        tone: added > 0 ? 'success' : 'secondary',
        detail: parts.join(', '),
      }
    }
  }
}
