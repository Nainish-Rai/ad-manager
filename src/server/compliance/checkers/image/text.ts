import type { Checker, CheckerFindingDraft, CheckerOutcome, CheckInput } from '../../types'
import { imageField, QUANTIFIED_WEIGHT_LOSS_IN_IMAGE, ruleFor } from './rules'

/** A regex match is a strong signal, but wording such as "up to" still needs a Reviewer's eye. */
const PATTERN_CONFIDENCE = 0.9

const AMOUNT = String.raw`\d+(?:[.,]\d+)?\s*\+?\s*(?:lbs?|pounds?|kgs?|kilos?|kilograms?)`
const PERIOD = String.raw`(?:\s+in\s+(?:just\s+|only\s+)?\d+\s*(?:days?|weeks?|months?))?`

/** "Lose 30 lbs in 30 days", "drop up to 20 pounds", "30 lbs in 30 days". */
const QUANTIFIED_WEIGHT_LOSS = [
  new RegExp(
    String.raw`\b(?:lose|lost|drop|dropped|shed|shred|melt|burn)\s+(?:up\s+to\s+|over\s+)?${AMOUNT}${PERIOD}`,
    'gi',
  ),
  new RegExp(String.raw`\b${AMOUNT}\s+in\s+(?:just\s+|only\s+)?\d+\s*(?:days?|weeks?|months?)`, 'gi'),
]

/** Text read from the image creative, checked for weight-loss promises that the copy checks never see. */
export const imageTextChecker: Checker = {
  id: 'image_text',
  layer: 'regulatory',
  async run(input) {
    return outcomeFor(input)
  },
}

function outcomeFor(input: CheckInput): CheckerOutcome {
  const { imageText, image } = input.adVersion
  switch (imageText.status) {
    case 'none':
      return input.adVersion.channel === 'meta' ? { status: 'skipped', reason: 'no_image' } : ran([])
    case 'unreadable':
      return {
        status: 'skipped',
        reason: image?.beforeAfter.status === 'unavailable' ? 'vision_unavailable' : 'image_unreadable',
      }
    case 'read':
      return ran(findingsIn(imageText.text, input))
  }
}

function ran(findings: readonly CheckerFindingDraft[]): CheckerOutcome {
  return { status: 'ran', findings }
}

function findingsIn(text: string, input: CheckInput): CheckerFindingDraft[] {
  const rule = ruleFor(QUANTIFIED_WEIGHT_LOSS_IN_IMAGE, input.rules)
  return matchesIn(text).map((match) => ({
    ruleId: rule.id,
    layer: rule.layer,
    severity: rule.severity,
    confidence: PATTERN_CONFIDENCE,
    span: {
      source: 'image_text',
      field: imageField(input),
      start: match.start,
      end: match.end,
      text: match.text,
    },
    citation: rule.citation,
    message: `The image promises a specific weight loss ("${match.text}"). Results like this need substantiation and are rarely typical.`,
  }))
}

type Match = { start: number; end: number; text: string }

/** Every match of every pattern, keeping the first of any that overlap. */
function matchesIn(text: string): Match[] {
  const all = QUANTIFIED_WEIGHT_LOSS.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0] })),
  ).sort((a, b) => a.start - b.start)
  return all.filter((match, i) => all.slice(0, i).every((earlier) => earlier.end <= match.start))
}
