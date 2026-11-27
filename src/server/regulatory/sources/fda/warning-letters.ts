import { z } from 'zod'

import { err, ok, type Result } from '../../../domain/result'
import { FDA_ORIGIN, getCachedBytes, getFreshText, type FetchReason } from './http'
import { dedupeKeyFor, toIsoDate, type LetterListing, type ListedRow } from './letters'
import { getLetterPageText, htmlToText, type TextReason } from './text'

/**
 * FDA warning letters, from the JSON feed behind the warning-letters page (a Drupal DataTables view, newest
 * posted first). Its full-text filter narrows ~3,800 letters to telehealth and compounded GLP-1 ones.
 */

const FEED_URL = `${FDA_ORIGIN}/datatables/views/ajax`
const FEED_VIEW = {
  _drupal_ajax: '1',
  _wrapper_format: 'drupal_ajax',
  view_name: 'warning_letter_solr_index',
  view_display_id: 'warning_letter_solr_block',
  view_base_path:
    'inspections-compliance-enforcement-and-criminal-investigations/compliance-actions-and-activities/warning-letters/datatables-data',
}
const SEARCH_TERMS = ['telehealth', 'compounded semaglutide', 'compounded tirzepatide'] as const
const FEED_PAGE_SIZE = 200
/** Advertising letters only: the same terms also match CGMP and unapproved-peptide letters. */
const ADVERTISING_SUBJECT = /telehealth|false\s*(&|and)\s*misleading/i

const feedResponse = z.object({ recordsTotal: z.number(), data: z.array(z.array(z.string()).min(5)) })

export async function listWarningLetters(): Promise<
  Result<ListedRow[], FetchReason | 'source_format_changed'>
> {
  const rows = new Map<string, ListedRow>()
  for (const term of SEARCH_TERMS) {
    const page = await getFeedPage(term)
    if (!page.ok) return page
    for (const row of page.value) {
      if (row.status === 'unparseable') rows.set(`unparseable:${row.label}`, row)
      else if (ADVERTISING_SUBJECT.test(row.letter.title)) rows.set(row.letter.dedupeKey, row)
    }
  }
  return ok([...rows.values()])
}

export async function getWarningLetterText(
  letter: LetterListing,
): Promise<Result<string, FetchReason | TextReason>> {
  const page = await getCachedBytes(letter.url)
  if (!page.ok) return page
  return getLetterPageText(new TextDecoder().decode(page.value))
}

async function getFeedPage(
  term: string,
): Promise<Result<ListedRow[], FetchReason | 'source_format_changed'>> {
  const query = new URLSearchParams({
    ...FEED_VIEW,
    start: '0',
    length: String(FEED_PAGE_SIZE),
    search_api_fulltext: term,
  })
  const body = await getFreshText(`${FEED_URL}?${query}`)
  if (!body.ok) return body
  const parsed = feedResponse.safeParse(parseJson(body.value))
  if (!parsed.success) return err('source_format_changed')
  return ok(parsed.data.data.map(toListedRow))
}

/** Columns: posted date, letter issue date, company link, issuing office, subject, … */
function toListedRow(columns: string[]): ListedRow {
  const [posted = '', issued = '', company = '', , subject = ''] = columns
  const href = /href="([^"]+)"/.exec(company)?.[1]
  const sourceId = href ? letterIdFromSlug(href) : undefined
  const publishedOn = toIsoDate(/datetime="([^"]+)"/.exec(posted)?.[1] ?? '')
  const issuedOn = toIsoDate(/datetime="([^"]+)"/.exec(issued)?.[1] ?? '')
  const companyName = htmlToText(company)
  if (!href || !sourceId || !publishedOn || !issuedOn || !companyName) {
    return { status: 'unparseable', label: companyName || href || 'Warning letter row' }
  }
  return {
    status: 'listed',
    letter: {
      source: 'fda_warning_letters',
      sourceId,
      dedupeKey: dedupeKeyFor('fda_warning_letters', sourceId),
      company: companyName,
      title: htmlToText(subject),
      url: new URL(href, FDA_ORIGIN).toString(),
      publishedAt: new Date(`${publishedOn}T00:00:00Z`),
      issuedOn,
    },
  }
}

/**
 * The MARCS-CMS id ending the slug (`…-ezra-730995-06082026`). Some letters, such as the September 2025
 * telehealth wave, have none (`…/healthy-living-clinic-09092025`); their slug is stable, so it is the id.
 */
function letterIdFromSlug(href: string): string | undefined {
  const marcsId = /-(\d{5,7})-\d{8}$/.exec(href)?.[1]
  return marcsId ?? /\/warning-letters\/([a-z0-9-]+)$/.exec(href)?.[1]
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
