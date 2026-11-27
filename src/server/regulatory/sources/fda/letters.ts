/** One FDA letter as listed by its source, before its text is fetched. */
export type FdaSource = 'fda_warning_letters' | 'opdp_untitled_letters'

export type LetterListing = {
  source: FdaSource
  /** MARCS-CMS id for warning letters, media id for untitled letters. */
  sourceId: string
  dedupeKey: string
  company: string
  title: string
  /** The page a Reviewer opens: the letter page, or the PDF for untitled letters. */
  url: string
  publishedAt: Date
  /** YYYY-MM-DD, the date on the letter. */
  issuedOn: string
}

/**
 * One row of a listing. A row FDA changed the shape of is still reported, so a format change surfaces as a
 * parse failure instead of silently shrinking the run.
 */
export type ListedRow = { status: 'listed'; letter: LetterListing } | { status: 'unparseable'; label: string }

export function dedupeKeyFor(source: FdaSource, sourceId: string): string {
  return `${source}:${sourceId}`
}

/** `MM/DD/YYYY` or an ISO timestamp to `YYYY-MM-DD`; undefined when it is neither. */
export function toIsoDate(value: string): string | undefined {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim())
  if (us) return `${us[3]}-${us[1]!.padStart(2, '0')}-${us[2]!.padStart(2, '0')}`
  const iso = /^(\d{4}-\d{2}-\d{2})T/.exec(value.trim())
  return iso?.[1]
}
