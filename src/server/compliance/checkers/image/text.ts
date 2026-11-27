import type { Checker, CheckerOutcome, CheckInput } from '../../types'

/**
 * Coverage for the text in the image creative. The wording checkers (#4 lexicon and LLM judge) check the text
 * once it is read; this checker makes an image whose text could not be read show as a gap, never as clean.
 */
export const imageTextChecker: Checker = {
  id: 'image_text',
  layer: 'regulatory',
  async run(input) {
    return outcomeFor(input)
  },
}

function outcomeFor(input: CheckInput): CheckerOutcome {
  const { imageText, image, channel } = input.adVersion
  switch (imageText.status) {
    case 'none':
      return channel === 'meta' ? { status: 'skipped', reason: 'no_image' } : { status: 'ran', findings: [] }
    case 'unreadable':
      return {
        status: 'skipped',
        reason: image?.beforeAfter.status === 'unavailable' ? 'vision_unavailable' : 'image_unreadable',
      }
    case 'read':
      return { status: 'ran', findings: [] }
  }
}
