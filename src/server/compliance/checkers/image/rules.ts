import type { Layer, Severity } from '../../../domain/verdict'
import type { CheckInput } from '../../types'

/**
 * The Rules the image checkers apply. An active Rule with the same code (from a Rule Pack, #4) wins, so its
 * Severity and citation follow the Rule Pack version; otherwise the checker uses the definition below.
 */
export type ImageRule = { id: string; layer: Layer; severity: Severity; citation: string }

type ImageRuleDefinition = { code: string; layer: Layer; severity: Severity; citation: string }

export const QUANTIFIED_WEIGHT_LOSS_IN_IMAGE: ImageRuleDefinition = {
  code: 'ftc.weight_loss.quantified_outcome',
  layer: 'regulatory',
  severity: 'S2',
  citation:
    'FTC, Gut Check: A Reference Guide for Media on Spotting False Weight Loss Claims (https://www.ftc.gov/business-guidance/resources/gut-check-reference-guide-media-spotting-false-weight-loss-claims)',
}

export const BEFORE_AFTER_IMAGERY: ImageRuleDefinition = {
  code: 'meta.before_after_imagery',
  layer: 'platform',
  severity: 'S2',
  citation:
    'Meta Advertising Standards, Health and wellness: ads must not contain "before-and-after" images or images with unexpected or unlikely results (https://transparency.meta.com/policies/ad-standards/)',
}

export function ruleFor(definition: ImageRuleDefinition, rules: CheckInput['rules']): ImageRule {
  const active = rules.find((rule) => rule.code === definition.code)
  if (!active) {
    const { code, ...rest } = definition
    return { id: code, ...rest }
  }
  return {
    id: active.id,
    layer: active.layer,
    severity: active.severity,
    citation: `${active.citation.sourceText} (${active.citation.sourceUrl})`,
  }
}

/** The stored image path a Finding points at; `image` when an older caller sent text without the image. */
export function imageField(input: CheckInput): string {
  return input.adVersion.image?.path ?? 'image'
}
