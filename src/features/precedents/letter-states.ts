import type { BadgeProps } from '@/ui/badge'
import type { RegulatoryUpdateState } from '@/server/domain/states'
import type { FdaLetterView, LetterOutcome } from '@/server/services/precedents'

type StateCopy = { label: string; detail: string; tone: NonNullable<BadgeProps['variant']> }

/** What one letter's outcome in a scraper run means for the operator. */
export const OUTCOME_COPY: Record<LetterOutcome['status'], StateCopy> = {
  extracted: { label: 'Extracted', detail: 'Quoted claims stored as Precedents.', tone: 'success' },
  duplicate: {
    label: 'Already stored',
    detail: 'Skipped: this letter was extracted on an earlier run.',
    tone: 'secondary',
  },
  fetch_failed: {
    label: 'Fetch failed',
    detail: 'fda.gov did not return the letter. Nothing was stored; the next run retries it.',
    tone: 'warning',
  },
  parse_failed: {
    label: 'Parse failed',
    detail: 'The page did not have the expected layout. Recorded; the next run retries it.',
    tone: 'destructive',
  },
  no_extractable_text: {
    label: 'No extractable text',
    detail: 'The PDF has no text layer (likely a scan). Recorded; read it by hand.',
    tone: 'warning',
  },
  extraction_failed: {
    label: 'Extraction failed',
    detail: 'The model output did not pass validation. The text is kept; the next run retries extraction.',
    tone: 'destructive',
  },
}

/** A stored letter's Regulatory Update state, refined by why it stopped short of extracted. */
export function letterStateCopy(letter: Pick<FdaLetterView, 'state' | 'failure'>): StateCopy {
  switch (letter.failure) {
    case 'parse_failed':
      return OUTCOME_COPY.parse_failed
    case 'no_extractable_text':
      return OUTCOME_COPY.no_extractable_text
    case 'extraction_failed':
      return OUTCOME_COPY.extraction_failed
    case null:
      return STATE_COPY[letter.state]
  }
}

const STATE_COPY: Record<RegulatoryUpdateState, StateCopy> = {
  fetched: { label: 'Fetched', detail: 'Text stored; extraction has not run yet.', tone: 'info' },
  extracted: OUTCOME_COPY.extracted,
  drafted_rule_change: {
    label: 'Rule change drafted',
    detail: 'Waiting in the Rule changes queue.',
    tone: 'info',
  },
  approved: { label: 'Approved', detail: 'Its Rule change was approved.', tone: 'success' },
  rejected: { label: 'Rejected', detail: 'Its Rule change was rejected.', tone: 'secondary' },
  duplicate: OUTCOME_COPY.duplicate,
  parse_failed: OUTCOME_COPY.parse_failed,
}
