import { z } from 'zod'

/** Rules opt in to the wording checkers (lexicon and LLM judge) with `data: { check: 'wording', … }`. */
export const WORDING_RULE_CHECK = 'wording'

/** The `data` of a wording Rule: lexicon patterns, when the Rule stands down, and guidance for the LLM judge. */
export const ruleDataSchema = z.object({
  check: z.literal(WORDING_RULE_CHECK),
  /**
   * Regular expressions matched case-insensitively. Confidence at or above the low-confidence threshold makes
   * a Finding on its own; below it the match shows as S4 until the LLM judge confirms it.
   */
  lexicon: z
    .array(z.object({ pattern: z.string().min(1), confidence: z.number().min(0).max(1) }))
    .default([]),
  /** The Rule does not apply when any of these patterns appears anywhere in the checked text (a disclosure). */
  unlessPresent: z.array(z.string().min(1)).default([]),
  /** The Rule does not apply when the Product Profile says the advertiser holds the platform certification. */
  unlessCertified: z.boolean().default(false),
  /** What the LLM judge looks for, including wording the patterns cannot catch. */
  judgeGuidance: z.string().min(1),
})

export type RuleData = z.input<typeof ruleDataSchema>
export type ParsedRuleData = z.output<typeof ruleDataSchema>
