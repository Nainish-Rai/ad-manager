import { err, ok, type Result } from '../../../domain/result'
import { FDA_ORIGIN, getCachedBytes, getFreshText, type FetchReason } from './http'
import { dedupeKeyFor, toIsoDate, type LetterListing, type ListedRow } from './letters'
import { getLetterPageText, getPdfText, htmlToText, type TextReason } from './text'

/**
 * OPDP untitled letters: one table on one page (every year, newest first). Letters are PDFs at
 * /media/{id}/download; older ones (before about 2018) are fda.gov pages instead. OPDP letters are all about
 * promotion, so every row is kept.
 */

const LISTING_URL = `${FDA_ORIGIN}/drugs/warning-letters-and-notice-violation-letters-pharmaceutical-companies/untitled-letters`

export async function listUntitledLetters(): Promise<
  Result<ListedRow[], FetchReason | 'source_format_changed'>
> {
  const page = await getFreshText(LISTING_URL)
  if (!page.ok) return page
  const table = /<table[^>]*summary="Untitled Letters[^"]*"[^>]*>([\s\S]*?)<\/table>/i.exec(page.value)
  const body = table?.[1] ? /<tbody>([\s\S]*?)<\/tbody>/i.exec(table[1])?.[1] : undefined
  if (!body) return err('source_format_changed')
  const rows = [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)].map((row) => toListedRow(row[1] ?? ''))
  return rows.length === 0 ? err('source_format_changed') : ok(rows)
}

export async function getUntitledLetterText(
  letter: LetterListing,
): Promise<Result<string, FetchReason | TextReason>> {
  const document = await getCachedBytes(letter.url)
  if (!document.ok) return document
  if (isPdfUrl(letter.url)) return getPdfText(document.value)
  return getLetterPageText(new TextDecoder().decode(document.value))
}

/** Cells: issued date, company with links (letter, promotional material), product, response, close-out. */
function toListedRow(row: string): ListedRow {
  const [issued = '', companyCell = '', productCell = ''] = [
    ...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi),
  ].map((cell) => cell[1] ?? '')
  const issuedOn = toIsoDate(htmlToText(issued))
  const company = htmlToText(
    /<p>([\s\S]*?)<\/p>/i.exec(companyCell)?.[1] ?? companyCell.split('<ul')[0] ?? '',
  )
  const href = /href="([^"]+)"[^>]*>\s*Untitled Letter/i.exec(companyCell)?.[1]
  const sourceId = href ? letterIdFromHref(href) : undefined
  if (!issuedOn || !company || !href || !sourceId)
    return { status: 'unparseable', label: company || 'Untitled letter row' }
  return {
    status: 'listed',
    letter: {
      source: 'opdp_untitled_letters',
      sourceId,
      dedupeKey: dedupeKeyFor('opdp_untitled_letters', sourceId),
      company,
      title: `Untitled letter: ${htmlToText(productCell) || company}`,
      url: new URL(href.replace(/\?.*$/, ''), FDA_ORIGIN).toString(),
      publishedAt: new Date(`${issuedOn}T00:00:00Z`),
      issuedOn,
    },
  }
}

/** The media id of a PDF, or the slug of an older letter page. */
function letterIdFromHref(href: string): string | undefined {
  const mediaId = /^\/media\/(\d+)\/download/.exec(href)?.[1]
  return mediaId ?? /^\/drugs\/[a-z0-9/-]*\/([a-z0-9-]+)$/.exec(href)?.[1]
}

function isPdfUrl(url: string): boolean {
  return /\/media\/\d+\/download$/.test(url)
}
