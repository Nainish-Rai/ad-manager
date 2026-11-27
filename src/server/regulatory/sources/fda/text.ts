import { extractText, getDocumentProxy } from 'unpdf'

import { err, ok, type Result } from '../../../domain/result'

/** Turning a letter page or PDF into plain text. A page without the expected layout is a parse failure. */

export type TextReason = 'parse_failed' | 'no_extractable_text'

/** Shorter than this, a letter body is a layout change or a scanned PDF, never a real letter. */
const MIN_LETTER_CHARS = 400

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  reg: '®',
  trade: '™',
  copy: '©',
  sect: '§',
}

/** The text of the `<article id="main-content">` on an fda.gov letter page. */
export function getLetterPageText(html: string): Result<string, TextReason> {
  const article = /<article[^>]*id="main-content"[^>]*>([\s\S]*?)<\/article>/i.exec(html)
  if (!article?.[1]) return err('parse_failed')
  const text = htmlToText(article[1])
  return text.length < MIN_LETTER_CHARS ? err('parse_failed') : ok(text)
}

export async function getPdfText(bytes: Uint8Array): Promise<Result<string, TextReason>> {
  let text: string
  try {
    // pdf.js transfers (detaches) the buffer it is given; the caller keeps its own.
    const pdf = await getDocumentProxy(bytes.slice())
    text = (await extractText(pdf, { mergePages: true })).text
  } catch {
    return err('parse_failed')
  }
  const normalized = collapseWhitespace(text)
  return normalized.length < MIN_LETTER_CHARS ? err('no_extractable_text') : ok(normalized)
}

export function htmlToText(html: string): string {
  const withoutCode = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
  const withBreaks = withoutCode.replace(/<\/?(p|div|br|li|h[1-6]|tr|ul|ol|section|blockquote)[^>]*>/gi, '\n')
  return collapseWhitespace(decodeEntities(withBreaks.replace(/<[^>]+>/g, ' ')))
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X'))
      return String.fromCodePoint(parseInt(code.slice(2), 16))
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10))
    return ENTITIES[code.toLowerCase()] ?? entity
  })
}

function collapseWhitespace(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}
