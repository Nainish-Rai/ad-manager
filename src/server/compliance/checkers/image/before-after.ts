import type { Checker, CheckerOutcome, CheckInput } from '../../types'
import { BEFORE_AFTER_IMAGERY, ruleFor } from './rules'

/** Before/after imagery as the vision model saw it while reading the image creative (#9). */
export const beforeAfterChecker: Checker = {
  id: 'image_before_after',
  layer: 'platform',
  async run(input) {
    return outcomeFor(input)
  },
}

function outcomeFor(input: CheckInput): CheckerOutcome {
  const { image, channel } = input.adVersion
  if (!image)
    return channel === 'meta' ? { status: 'skipped', reason: 'no_image' } : { status: 'ran', findings: [] }
  switch (image.beforeAfter.status) {
    case 'unavailable':
      return { status: 'skipped', reason: 'vision_unavailable' }
    case 'not_detected':
      return { status: 'ran', findings: [] }
    case 'detected':
      return detected(image.path, image.beforeAfter, input)
  }
}

function detected(
  path: string,
  reading: { confidence: number; description: string },
  input: CheckInput,
): CheckerOutcome {
  const rule = ruleFor(BEFORE_AFTER_IMAGERY, input.rules)
  return {
    status: 'ran',
    findings: [
      {
        ruleId: rule.id,
        layer: rule.layer,
        severity: rule.severity,
        confidence: reading.confidence,
        span: { source: 'image', field: path, start: 0, end: 0, text: reading.description },
        citation: rule.citation,
        message:
          'The image shows before/after imagery, which Meta does not allow in health and wellness ads.',
      },
    ],
  }
}
