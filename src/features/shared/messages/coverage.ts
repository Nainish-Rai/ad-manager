import type { CheckerFailure, SkipReason } from '@/server/compliance'

import type { UserMessage } from './types'

/** Copy for a Check's coverage notes: why a checker was skipped or failed, shown beside the Findings. */
export const coverageMessages: Record<SkipReason | CheckerFailure, UserMessage> = {
  product_profile_incomplete: {
    title: 'Some checks were skipped because the Product Profile is incomplete.',
    action: 'Fill in the missing Product Profile facts, then run the Check again.',
  },
  no_destination: {
    title: 'The Destination was not checked because the Ad has none.',
    action: 'Add the landing page URL to include it in the Check.',
  },
  destination_unavailable: {
    title: 'The Destination could not be read, so it was not checked.',
    action: 'Make sure the page loads publicly, then run the Check again.',
  },
  no_image_text: {
    title: 'No text could be read from the image, so it was not checked.',
    action: 'Review the image by eye, or upload a clearer version.',
  },
  no_claims_library: {
    title: 'Claims were not compared with the Approved Claims library because it is empty.',
    action: 'Add Approved Claims for this Brand.',
  },
  judge_unavailable: {
    title: 'The AI judge was skipped; these results come from the word lists only.',
    action: 'Run the Check again once AI is available to catch wording the lists miss.',
  },
  model_unavailable: {
    title: 'An AI check could not reach the model.',
    action: 'Run the Check again shortly.',
  },
  model_output_invalid: {
    title: 'The AI judge returned an answer we could not validate, so this Check is incomplete.',
    action: 'Run the Check again.',
  },
  checker_error: {
    title: 'One of the checks failed unexpectedly, so this Check is incomplete.',
    action: 'Run the Check again; contact support if it keeps failing.',
  },
}
