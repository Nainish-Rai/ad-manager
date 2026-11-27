import type { Layer, Severity } from '../../../domain/verdict'
import type { CheckRule } from '../../types'
import { citationOf } from '../wording'

/** Rules opt in to the before/after checker with `data: { check: 'before_after_imagery' }`. */
export const BEFORE_AFTER_RULE_CHECK = 'before_after_imagery'

export type BeforeAfterRule = { id: string; layer: Layer; severity: Severity; citation: string }

/** Used until a Rule Pack carries a before/after Rule, so the Platform Finding never silently disappears. */
const FALLBACK_RULE: BeforeAfterRule = {
  id: 'builtin:meta-before-after-imagery',
  layer: 'platform',
  severity: 'S2',
  citation:
    'Meta Advertising Standards, Health and Wellness: ads must not contain “before-and-after” images or images ' +
    'with unexpected or unlikely results.',
}

export function beforeAfterRule(rules: readonly CheckRule[]): BeforeAfterRule {
  const rule = rules.find((candidate) => candidate.data.check === BEFORE_AFTER_RULE_CHECK)
  if (!rule) return FALLBACK_RULE
  return { id: rule.id, layer: rule.layer, severity: rule.severity, citation: citationOf(rule) }
}
