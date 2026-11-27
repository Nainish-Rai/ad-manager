import type { AiReason } from '../../../ai'
import { err, ok, type Result } from '../../../domain/result'
import { writeEvalExamples } from './eval-set'
import { extractLetter } from './extraction'
import { wait, type FetchReason } from './http'
import type { FdaSource, LetterListing, ListedRow } from './letters'
import {
  getStoredLetter,
  linkUnlinkedPrecedents,
  markExtractionFailed,
  RETRIED_STATES,
  saveExtractedLetter,
  saveFetchedLetter,
  saveUnparseableLetter,
} from './store'
import type { TextReason } from './text'
import { getUntitledLetterText, listUntitledLetters } from './untitled-letters'
import { getWarningLetterText, listWarningLetters } from './warning-letters'

/**
 * FDA warning letters and OPDP untitled letters: list newest first, skip letters already extracted, fetch and
 * parse each letter, extract its quoted claims, store Precedents linked to Rules and write the eval set.
 * One letter failing never stops the run; only an unreachable or reshaped listing fails the whole source.
 */

export type { FdaSource } from './letters'

/** Small on purpose: fda.gov is a public service, and extraction is the slow step anyway. */
const LETTER_CONCURRENCY = 2
const PAUSE_BETWEEN_LETTERS_MS = 500
export const DEFAULT_LETTER_LIMIT = 20

export type IngestFdaOptions = { limit: number; since?: Date }

export type LetterOutcome =
  | { status: 'extracted'; precedents: number; evalExamples: number; droppedQuotes: number }
  | { status: 'duplicate' }
  | { status: 'fetch_failed' }
  | { status: 'parse_failed' }
  | { status: 'no_extractable_text' }
  | { status: 'extraction_failed'; reason: AiReason }

export type LetterReport = { label: string; url?: string; outcome: LetterOutcome }

export type IngestReport = { source: FdaSource; listed: number; letters: LetterReport[] }

export type IngestFdaReason = FetchReason | 'source_format_changed'

export async function ingestFdaSource(
  source: FdaSource,
  options: IngestFdaOptions,
): Promise<Result<IngestReport, IngestFdaReason>> {
  const listed = await listLetters(source)
  if (!listed.ok) return err(listed.reason)
  const rows = selectRows(listed.value, options)
  const letters = await mapWithConcurrency(rows, LETTER_CONCURRENCY, ingestRow)
  return ok({ source, listed: listed.value.length, letters })
}

/** Links stored Precedents to Rules seeded after their letters were ingested. */
export async function linkPrecedentsToRules(): Promise<number> {
  return linkUnlinkedPrecedents()
}

function listLetters(source: FdaSource) {
  switch (source) {
    case 'fda_warning_letters':
      return listWarningLetters()
    case 'opdp_untitled_letters':
      return listUntitledLetters()
  }
}

function getLetterText(letter: LetterListing): Promise<Result<string, FetchReason | TextReason>> {
  switch (letter.source) {
    case 'fda_warning_letters':
      return getWarningLetterText(letter)
    case 'opdp_untitled_letters':
      return getUntitledLetterText(letter)
  }
}

/** Newest first, within `since`, at most `limit` letters. Unparseable rows always count toward the report. */
function selectRows(rows: ListedRow[], options: IngestFdaOptions): ListedRow[] {
  const letters = rows
    .filter((row) => row.status === 'listed')
    .filter((row) => !options.since || row.letter.publishedAt >= options.since)
    // Waves of letters share a posted date; the dedupe key keeps their order the same on every run.
    .sort(
      (a, b) =>
        b.letter.publishedAt.getTime() - a.letter.publishedAt.getTime() ||
        a.letter.dedupeKey.localeCompare(b.letter.dedupeKey),
    )
    .slice(0, options.limit)
  return [...letters, ...rows.filter((row) => row.status === 'unparseable')]
}

async function ingestRow(row: ListedRow): Promise<LetterReport> {
  switch (row.status) {
    case 'unparseable':
      return { label: row.label, outcome: { status: 'parse_failed' } }
    case 'listed':
      return {
        label: `${row.letter.company} (${row.letter.issuedOn})`,
        url: row.letter.url,
        outcome: await ingestLetter(row.letter),
      }
  }
}

async function ingestLetter(letter: LetterListing): Promise<LetterOutcome> {
  const stored = await getStoredLetter(letter.dedupeKey)
  if (stored && !RETRIED_STATES.includes(stored.state)) return { status: 'duplicate' }
  const text =
    stored?.state === 'fetched' && stored.rawText ? ok(stored.rawText) : await getLetterText(letter)
  if (!text.ok) return recordTextFailure(letter, text.reason)
  const regulatoryUpdateId = await saveFetchedLetter(letter, text.value)
  const extraction = await extractLetter(letter, text.value)
  if (!extraction.ok) {
    await markExtractionFailed(regulatoryUpdateId)
    return { status: 'extraction_failed', reason: extraction.reason }
  }
  const precedents = await saveExtractedLetter(regulatoryUpdateId, letter, extraction.value)
  const evalExamples = await writeEvalExamples(letter, extraction.value)
  return { status: 'extracted', precedents, evalExamples, droppedQuotes: extraction.value.droppedQuotes }
}

/** A fetch failure stores nothing, so the next run retries it; a parse failure is recorded on the letter. */
async function recordTextFailure(
  letter: LetterListing,
  reason: FetchReason | TextReason,
): Promise<LetterOutcome> {
  switch (reason) {
    case 'source_unreachable':
      return { status: 'fetch_failed' }
    case 'parse_failed':
    case 'no_extractable_text':
      await saveUnparseableLetter(letter, reason)
      return { status: reason }
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index]!)
      await wait(PAUSE_BETWEEN_LETTERS_MS)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}
