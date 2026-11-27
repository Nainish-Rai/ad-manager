import { z } from 'zod'

import { generateStructured, type AiReason } from '../../../ai'
import { err, ok, type Result } from '../../../domain/result'
import { VIOLATION_TYPE_LABELS, VIOLATION_TYPES } from '../../../domain/violation-types'
import type { LetterListing } from './letters'

/** LLM extraction of a letter's quoted claims into the fixed violation taxonomy. */

/** Long letters are cut here; the cited claims come early in every letter we have seen. */
const MAX_LETTER_CHARS = 40_000
/** Shorter quotes are fragments ("FDA-approved") that would match almost any ad. */
const MIN_QUOTE_CHARS = 12

const CHANNELS = ['website', 'social_media', 'paid_ad', 'email', 'video', 'print', 'other'] as const

const letterExtraction = z.object({
  company: z.string().min(1),
  product: z.string().min(1),
  channel: z.enum(CHANNELS),
  quotedClaims: z.array(
    z.object({ text: z.string().min(1), violationTypes: z.array(z.enum(VIOLATION_TYPES)).min(1) }),
  ),
  violationTypes: z.array(z.enum(VIOLATION_TYPES)),
  citedRegulation: z.string(),
  date: z.string(),
  summary: z.string().min(1),
})
export type LetterExtraction = z.infer<typeof letterExtraction>

export type ExtractionReason = AiReason

const SYSTEM = `You extract enforcement precedents from FDA warning letters and OPDP untitled letters about drug advertising.

Return:
- company: the company the letter is addressed to (use the dba name when given).
- product: the drug or product the cited claims promote.
- channel: where the claims appeared.
- quotedClaims: every promotional statement the letter quotes as violative, copied VERBATIM from the letter's quotation marks (no paraphrase, no ellipses you added). Each with the violation types it shows. Leave the list empty when the letter quotes no promotional wording (for example a manufacturing letter).
- violationTypes: the union of all types in the letter.
- citedRegulation: the statutes or regulations cited, e.g. "FD&C Act 502(a), 502(bb); 21 CFR 202.1(e)".
- date: the letter date as YYYY-MM-DD.
- summary: one plain sentence a compliance reviewer can scan.

Violation types (use only these keys):
${VIOLATION_TYPES.map((type) => `- ${type}: ${VIOLATION_TYPE_LABELS[type]}`).join('\n')}

Guidance: "same active ingredient as Ozempic", "generic Wegovy" or implying a compounded drug is FDA-approved or equivalent to the brand is compounded_sameness. Labels or wording implying the telehealth company makes the drug when a pharmacy compounds it is obscured_compounder. Benefit claims without balancing risk information is risk_omission_or_minimization. Claims of better results than approved drugs is misleading_superiority.`

export type ExtractedLetter = LetterExtraction & { droppedQuotes: number }

export async function extractLetter(
  letter: LetterListing,
  letterText: string,
): Promise<Result<ExtractedLetter, ExtractionReason>> {
  const result = await generateStructured('extraction', letterExtraction, {
    system: SYSTEM,
    prompt: `Letter from ${letter.url} (issued ${letter.issuedOn}):\n\n${letterText.slice(0, MAX_LETTER_CHARS)}`,
  })
  if (!result.ok) return err(result.reason)
  return ok(keepVerbatimQuotes(result.value, letterText))
}

/** A quote the model paraphrased or invented would poison the eval set, so only verbatim quotes survive. */
function keepVerbatimQuotes(extraction: LetterExtraction, letterText: string): ExtractedLetter {
  const haystack = normalizeQuote(letterText)
  const verbatim = extraction.quotedClaims
    .map((claim) => ({ ...claim, text: trimQuote(claim.text) }))
    .filter((claim) => claim.text.length >= MIN_QUOTE_CHARS && haystack.includes(normalizeQuote(claim.text)))
  const unique = [...new Map(verbatim.map((claim) => [normalizeQuote(claim.text), claim])).values()]
  return {
    ...extraction,
    quotedClaims: unique,
    droppedQuotes: extraction.quotedClaims.length - unique.length,
  }
}

function trimQuote(text: string): string {
  return text
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim()
}

function normalizeQuote(text: string): string {
  // Letters vary curly and straight quotes, dashes and ™ marks; compare words only.
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
