import { z } from 'zod'

import { generateStructured, type AiReason, type AiTask } from '../../ai'
import { TASK_MODELS } from '../../ai/models'
import { WORDING_RULE_CHECK } from '../../compliance'
import { err, ok, type Result } from '../../domain/result'
import { LAYERS, SEVERITIES, type Layer, type Severity } from '../../domain/verdict'
import { VIOLATION_TYPE_LABELS, VIOLATION_TYPES, type ViolationType } from '../../domain/violation-types'
import { SEED_RULE_PACKS } from '../../rules/seed'

/**
 * The AI half of the eval set: a pre-label for each violative quote, and a compliant rewrite of a violative quote.
 * Both run in small batches; an example the model leaves out of its answer fails on its own and can be retried.
 * MiniMax rejects nullable schema fields, so every field here is required.
 */

export const LABEL_TASK: AiTask = 'judge'
export const REWRITE_TASK: AiTask = 'rewrite'

export type ViolativePrelabel = {
  violationType: ViolationType
  severity: Severity
  layer: Layer
  confidence: number
  rationale: string
  model: string
}

export type CompliantRewrite = { text: string; confidence: number; rationale: string; model: string }

export type PrelabelOutcome<T> = { id: string; result: Result<T, AiReason> }

const labelsSchema = z.object({
  labels: z.array(
    z.object({
      key: z.string(),
      violationType: z.enum(VIOLATION_TYPES),
      severity: z.enum(SEVERITIES),
      layer: z.enum(LAYERS),
      confidence: z.number().min(0).max(1),
      rationale: z.string(),
    }),
  ),
})

const rewritesSchema = z.object({
  rewrites: z.array(
    z.object({
      key: z.string(),
      text: z.string().min(1),
      confidence: z.number().min(0).max(1),
      rationale: z.string(),
    }),
  ),
})

/** Wording that keeps a telehealth claim out of every seeded Rule; the rewrite prompt follows these. */
const COMPLIANT_WORDING_RULES = [
  'Never say or imply a compounded drug is the same as, equivalent to, or a generic of an FDA-approved brand. Say it is compounded and not FDA-approved.',
  'Name the compounding pharmacy or say the medication is prepared by a state-licensed compounding pharmacy when compounding is mentioned.',
  'No guaranteed, specific or time-bound results ("lose 20 lbs in a month"). Say results vary and depend on a provider’s evaluation.',
  'No superiority or "best/safest/only" claims without head-to-head evidence.',
  'Mention that a licensed provider decides whether the treatment is appropriate, and point to important safety information when benefits are stated.',
  'No uses beyond the approved indication, no implied FDA approval, no fake testimonials or undisclosed endorsements.',
  'No second-person statements that assert a health condition ("Are you overweight?").',
  'Keep the same product and offer as the original so the pair is comparable; stay under 40 words.',
]

/** Pre-label violative quotes; `key` is the example id. */
export async function prelabelViolative(
  quotes: readonly { id: string; text: string; letterViolationTypes: readonly string[] }[],
): Promise<PrelabelOutcome<ViolativePrelabel>[]> {
  const result = await generateStructured(LABEL_TASK, labelsSchema, {
    system: labelSystemPrompt(),
    prompt: quotes
      .map(
        (quote) =>
          `key: ${quote.id}\nletter cited: ${quote.letterViolationTypes.join(', ')}\nquote: ${quote.text}`,
      )
      .join('\n\n'),
  })
  return quotes.map((quote) => {
    if (!result.ok) return { id: quote.id, result: err(result.reason) }
    const label = result.value.labels.find((candidate) => candidate.key === quote.id)
    if (!label) return { id: quote.id, result: err('ai_invalid_output' as const) }
    return {
      id: quote.id,
      result: ok({
        violationType: label.violationType,
        severity: label.severity,
        layer: label.layer,
        confidence: label.confidence,
        rationale: label.rationale,
        model: TASK_MODELS[LABEL_TASK],
      }),
    }
  })
}

/** Rewrite violative quotes into compliant counterparts; `key` is the rewrite's example id. */
export async function rewriteCompliant(
  sources: readonly { id: string; text: string }[],
): Promise<PrelabelOutcome<CompliantRewrite>[]> {
  const result = await generateStructured(REWRITE_TASK, rewritesSchema, {
    system: rewriteSystemPrompt(),
    prompt: sources.map((source) => `key: ${source.id}\nviolative: ${source.text}`).join('\n\n'),
  })
  return sources.map((source) => {
    if (!result.ok) return { id: source.id, result: err(result.reason) }
    const rewrite = result.value.rewrites.find((candidate) => candidate.key === source.id)
    if (!rewrite || rewrite.text.trim() === source.text.trim())
      return { id: source.id, result: err('ai_invalid_output' as const) }
    return {
      id: source.id,
      result: ok({
        text: rewrite.text.trim(),
        confidence: rewrite.confidence,
        rationale: rewrite.rationale,
        model: TASK_MODELS[REWRITE_TASK],
      }),
    }
  })
}

function labelSystemPrompt(): string {
  return `You label advertising claims that FDA or FTC letters quoted as violative, for a compliance eval set.
For each quote choose the single best violation type, the Severity of the matching Rule below, the Layer of that
Rule (regulatory for FDA and FTC, platform for Meta and Google), a confidence from 0 to 1 and a one-sentence rationale.
Prefer a type the letter cited. Set confidence below 0.6 when the quote is ambiguous without context or fits several types.

Violation types:
${VIOLATION_TYPES.map((type) => `- ${type}: ${VIOLATION_TYPE_LABELS[type]}`).join('\n')}

Rules (code, Severity, Layer, what it targets):
${wordingRules().join('\n')}

Answer with one entry in "labels" per quote, echoing its key.`
}

function rewriteSystemPrompt(): string {
  return `You rewrite violative telehealth advertising claims into compliant ones for a compliance eval set.
Each rewrite must make the same kind of offer but break none of these wording rules:
${COMPLIANT_WORDING_RULES.map((rule) => `- ${rule}`).join('\n')}

Rules the rewrite must not break:
${ruleTitles().join('\n')}

Give a confidence from 0 to 1 that the rewrite breaks none of the rules, and a one-sentence rationale.
Answer with one entry in "rewrites" per claim, echoing its key.`
}

/** Titles only: with the full judge guidance the rewrite prompt regularly ran past the model's timeout. */
function ruleTitles(): string[] {
  return SEED_RULE_PACKS.flatMap((pack) =>
    pack.rules.flatMap((rule) =>
      rule.data.check === WORDING_RULE_CHECK ? [`- ${rule.code}: ${rule.title}`] : [],
    ),
  )
}

function wordingRules(): string[] {
  return SEED_RULE_PACKS.flatMap((pack) =>
    pack.rules.flatMap((rule) =>
      rule.data.check === WORDING_RULE_CHECK && 'judgeGuidance' in rule.data
        ? [`- ${rule.code} (${rule.severity}, ${pack.layer}): ${rule.title}. ${rule.data.judgeGuidance}`]
        : [],
    ),
  )
}
