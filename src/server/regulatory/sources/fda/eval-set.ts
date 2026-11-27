import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { ExtractedLetter } from './extraction'
import type { LetterListing } from './letters'

/**
 * Labeled examples for the compliance eval harness: each quoted claim from a letter with the violation types
 * FDA cited. One file per letter, keyed by its dedupe key, so re-running a letter rewrites its own file.
 */

const EVAL_DIR = path.join(process.cwd(), 'evals/fda-letters')

export type EvalExample = { text: string; label: 'violative'; violationTypes: string[] }

export async function writeEvalExamples(letter: LetterListing, extraction: ExtractedLetter): Promise<number> {
  if (extraction.quotedClaims.length === 0) return 0
  const examples: EvalExample[] = extraction.quotedClaims.map((claim) => ({
    text: claim.text,
    label: 'violative',
    violationTypes: claim.violationTypes,
  }))
  const file = {
    source: {
      dedupeKey: letter.dedupeKey,
      kind: letter.source,
      company: letter.company,
      issuedOn: letter.issuedOn,
      url: letter.url,
    },
    product: extraction.product,
    channel: extraction.channel,
    citedRegulation: extraction.citedRegulation,
    examples,
  }
  await mkdir(EVAL_DIR, { recursive: true })
  await writeFile(
    path.join(EVAL_DIR, `${letter.dedupeKey.replace(':', '-')}.json`),
    `${JSON.stringify(file, null, 2)}\n`,
  )
  return examples.length
}
