import type { CheckInput, CheckRule } from '../../types'
import type { Layer, Severity } from '../../../domain/verdict'

/** Rules a profile checker enforces opt out of the wording checkers with `data: { check: 'product_profile' }`. */
export const PRODUCT_PROFILE_RULE_CHECK = 'product_profile'

/**
 * The Rule a profile checker enforces, found in the active Rule Packs by `code` (seeded in `server/rules/seed.ts`).
 * When no active pack carries it (a pack seeded before the Rule existed), the checker falls back to this built-in
 * copy so the check still runs and cites its source.
 */
export type ProfileRule = {
  code: string
  layer: Layer
  severity: Severity
  citation: string
  sourceUrl: string
}

export type AppliedRule = { ruleId: string; layer: Layer; severity: Severity; citation: string }

export function applyRule(input: CheckInput, fallback: ProfileRule): AppliedRule {
  const fromPack = input.rules.find((rule) => rule.code === fallback.code)
  return fromPack ? fromRulePack(fromPack) : fromFallback(fallback)
}

function fromRulePack(rule: CheckRule): AppliedRule {
  return {
    ruleId: rule.id,
    layer: rule.layer,
    severity: rule.severity,
    citation: `${rule.citation.sourceText} (${rule.citation.sourceUrl})`,
  }
}

function fromFallback(rule: ProfileRule): AppliedRule {
  return {
    ruleId: `builtin:${rule.code.toLowerCase()}`,
    layer: rule.layer,
    severity: rule.severity,
    citation: `${rule.citation} (${rule.sourceUrl})`,
  }
}
