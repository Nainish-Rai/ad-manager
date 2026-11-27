import { MAX_PAGE_TEXT_CHARS } from './limits'

/** Elements whose content is never visible page text. `noscript` is dropped so "enable JavaScript" doesn't count. */
const INVISIBLE_ELEMENTS = ['head', 'script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object']

const BLOCK_TAGS =
  /<\/?(?:p|div|section|article|header|footer|main|aside|nav|li|ul|ol|h[1-6]|br|tr|td|th|table|blockquote|figcaption|button|label|form)\b[^>]*>/gi

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  reg: '®',
  trade: '™',
  copy: '©',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  bull: '•',
  middot: '·',
  deg: '°',
}

export type ExtractedText = { text: string; truncated: boolean }

/** Visible text of an HTML page without running it: what a visitor reads before any script adds more. */
export function extractVisibleText(html: string): ExtractedText {
  const text = collapseWhitespace(decodeEntities(stripTags(removeInvisible(html))))
  if (text.length <= MAX_PAGE_TEXT_CHARS) return { text, truncated: false }
  return { text: text.slice(0, MAX_PAGE_TEXT_CHARS), truncated: true }
}

function removeInvisible(html: string): string {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, ' ')
  return INVISIBLE_ELEMENTS.reduce(
    (current, tag) => current.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), ' '),
    withoutComments,
  )
}

function stripTags(html: string): string {
  return html.replace(BLOCK_TAGS, '\n').replace(/<[^>]*>/g, ' ')
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X'))
      return codePoint(Number.parseInt(body.slice(2), 16), entity)
    if (body.startsWith('#')) return codePoint(Number.parseInt(body.slice(1), 10), entity)
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity
  })
}

function codePoint(value: number, fallback: string): string {
  return Number.isInteger(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : fallback
}

function collapseWhitespace(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n')
}
