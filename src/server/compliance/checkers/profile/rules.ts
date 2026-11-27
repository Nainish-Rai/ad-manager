import type { CheckInput, CheckRule } from '../../types'
import type { Layer, Severity } from '../../../domain/verdict'

/**
 * The Rule a profile checker enforces. A Rule Pack can carry it under the same `code` (#4 seeds them);
 * until it does, the checker falls back to the built-in Rule below so the check still runs and cites its source.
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
    ruleId: `profile.${rule.code}`,
    layer: rule.layer,
    severity: rule.severity,
    citation: `${rule.citation} (${rule.sourceUrl})`,
  }
}
