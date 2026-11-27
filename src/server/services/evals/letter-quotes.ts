import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { VIOLATION_TYPES, type ViolationType } from '../../domain/violation-types'

/** Claims quoted verbatim in the FDA letters #7 wrote to `evals/fda-letters/`, one file per letter. */

const LETTERS_DIR = path.join(process.cwd(), 'evals/fda-letters')

const letterFileSchema = z.object({
  source: z.object({
    dedupeKey: z.string(),
    company: z.string(),
    issuedOn: z.string(),
    url: z.string(),
  }),
  examples: z.array(
    z.object({ text: z.string().min(1), violationTypes: z.array(z.enum(VIOLATION_TYPES)).min(1) }),
  ),
})

export type LetterQuote = {
  dedupeKey: string
  text: string
  letterDedupeKey: string
  letterUrl: string
  letterCompany: string
  letterIssuedOn: string
  violationTypes: ViolationType[]
}

/** Every quote across the stored letters, once per wording, newest letter first. Unreadable files are skipped. */
export async function getLetterQuotes(): Promise<LetterQuote[]> {
  const files = await letterFiles()
  const letters = (await Promise.all(files.map(readLetterFile))).filter((letter) => letter !== undefined)
  letters.sort((a, b) => b.source.issuedOn.localeCompare(a.source.issuedOn))
  const quotes = letters.flatMap((letter) =>
    letter.examples.map((example) => ({
      dedupeKey: quoteDedupeKey(letter.source.dedupeKey, example.text),
      text: example.text,
      letterDedupeKey: letter.source.dedupeKey,
      letterUrl: letter.source.url,
      letterCompany: letter.source.company,
      letterIssuedOn: letter.source.issuedOn,
      violationTypes: example.violationTypes,
    })),
  )
  return [...new Map(quotes.map((quote) => [normalized(quote.text), quote])).values()]
}

/**
 * Up to `count` quotes spread across violation types: one of each type per round, so rare types are all taken
 * before common ones fill the rest. Quotes whose wording is in `taken` are skipped.
 */
export function pickBalanced<T extends { text: string; violationTypes: readonly string[] }>(
  quotes: readonly T[],
  count: number,
  taken: ReadonlySet<string>,
): T[] {
  const groups = new Map<string, T[]>()
  for (const quote of quotes) {
    if (taken.has(normalized(quote.text))) continue
    const type = quote.violationTypes[0] ?? ''
    groups.set(type, [...(groups.get(type) ?? []), quote])
  }
  const queues = [...groups.values()].sort((a, b) => a.length - b.length)
  const picked: T[] = []
  while (picked.length < count && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift()
      if (next && picked.length < count) picked.push(next)
    }
  }
  return picked
}

export function normalized(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase()
}

function quoteDedupeKey(letterDedupeKey: string, text: string): string {
  const hash = createHash('sha256').update(normalized(text)).digest('hex').slice(0, 12)
  return `letter_quote:${letterDedupeKey}:${hash}`
}

async function letterFiles(): Promise<string[]> {
  try {
    const names = await readdir(LETTERS_DIR)
    return names.filter((name) => name.endsWith('.json')).map((name) => path.join(LETTERS_DIR, name))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function readLetterFile(file: string) {
  try {
    const parsed = letterFileSchema.safeParse(JSON.parse(await readFile(file, 'utf8')))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}
