import type { StudioReason } from '@/server/services/studio'

import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const studioMessages: Record<StudioReason, UserMessage> = {
  ...commonMessages,
  ...aiMessages,
  no_approved_claims: {
    title: 'This Brand has no Approved Claims yet.',
    action: 'Add Approved Claims so Variants can make health claims.',
  },
  fix_loop_exhausted: {
    title: 'Some Findings remain after up to 3 rounds of Check and rewrite.',
    action: 'Review the remaining Findings by hand.',
  },
  no_claim_safe_variant: {
    title: 'No draft for this Variant kept to the Approved Claims.',
    action: 'Generate again, or add Approved Claims that cover the angle.',
  },
  check_failed: {
    title: 'This Variant could not be checked.',
    action: 'Generate again. If it keeps happening, tell your operator.',
  },
  variant_not_ready: {
    title: 'That Variant is not ready to save yet.',
    action: 'Wait for its Check to finish, then save it.',
  },
}
