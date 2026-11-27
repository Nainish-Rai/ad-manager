import { z } from 'zod'

import { err, ok, type Result } from '../../../domain/result'
import type { CheckerFailure, CheckInput, FindingSpan, StructuredModel } from '../../types'

export const CLAIM_TYPES = ['efficacy', 'quantitative', 'safety', 'other'] as const
export type ClaimType = (typeof CLAIM_TYPES)[number]

/** A Claim found in the Ad Version, located in the field it came from. */
export type ExtractedClaim = { text: string; type: ClaimType; confidence: number; span: FindingSpan }

export const MAX_CLAIMS_PER_AD = 20

const IMAGE_TEXT_FIELD = 'image_text'

const extractedClaimsSchema = z.object({
  claims: z
    .array(
      z.object({
        field: z.string(),
        quote: z.string().min(1),
        type: z.enum(CLAIM_TYPES),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(MAX_CLAIMS_PER_AD),
})

const EXTRACTION_SYSTEM = `You find Claims in US telehealth ads: statements that require substantiation.
Claim types:
- efficacy: what the product does for the body or health (works, treats, helps lose weight, regrows hair).
- quantitative: any number, percentage, time frame or comparison about results ("lose 15%", "in 4 weeks", "2x").
- safety: statements about side effects, safety or tolerability.
- other: any other factual statement needing evidence (doctor-backed, clinically proven, FDA-related).
Do not extract prices, calls to action, shipping, or plain product descriptions.
Quote each Claim exactly as it appears in its field, character for character. Use "quantitative" when a
statement has a number about results, even if it is also about efficacy. confidence is how sure you are the
quote is a Claim needing substantiation.`

type AdText = { source: FindingSpan['source']; field: string; text: string }

/** Ask the model for the Claims in the Ad Version's copy and image text. */
export async function extractClaims(
  input: CheckInput,
  model: StructuredModel,
): Promise<Result<ExtractedClaim[], CheckerFailure>> {
  const texts = adTextsOf(input)
  if (texts.length === 0) return ok([])
  const result = await model.generateStructured('judge', extractedClaimsSchema, {
    system: EXTRACTION_SYSTEM,
    prompt: texts.map((entry) => `<field name="${entry.field}">\n${entry.text}\n</field>`).join('\n'),
  })
  if (!result.ok) return err(failureFor(result.reason))
  return ok(result.value.claims.flatMap((claim) => locate(claim, texts)))
}

export function failureFor(reason: string): CheckerFailure {
  return reason === 'ai_invalid_output' ? 'model_output_invalid' : 'model_unavailable'
}

function adTextsOf(input: CheckInput): AdText[] {
  const fields = Object.entries(input.adVersion.fields)
    .filter(([, text]) => text.trim().length > 0)
    .map(([field, text]) => ({ source: 'ad_field' as const, field, text }))
  const image = input.adVersion.imageText
  if (image.status !== 'read' || !image.text.trim()) return fields
  return [...fields, { source: 'image_text', field: IMAGE_TEXT_FIELD, text: image.text }]
}

/**
 * Point the Claim at its exact characters. A quote the model paraphrased falls back to the whole field;
 * a field the model invented drops the Claim.
 */
function locate(
  claim: z.infer<typeof extractedClaimsSchema>['claims'][number],
  texts: readonly AdText[],
): ExtractedClaim[] {
  const entry = texts.find((text) => text.field === claim.field)
  if (!entry) return []
  const start = entry.text.toLowerCase().indexOf(claim.quote.toLowerCase())
  const span: FindingSpan =
    start === -1
      ? { source: entry.source, field: entry.field, start: 0, end: entry.text.length, text: entry.text }
      : {
          source: entry.source,
          field: entry.field,
          start,
          end: start + claim.quote.length,
          text: entry.text.slice(start, start + claim.quote.length),
        }
  return [{ text: claim.quote, type: claim.type, confidence: claim.confidence, span }]
}
