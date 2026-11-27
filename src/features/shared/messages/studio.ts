import type { StudioReason } from '@/server/services/studio'

import { aiMessages } from './ai'
import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const studioMessages: Record<StudioReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  character_limit_exceeded: {
    title: 'A field is over its character limit.',
    action: 'Shorten the highlighted field.',
  },
  upload_too_large: { title: 'That image is too large.', action: 'Upload an image under 10 MB.' },
  unsupported_file_type: { title: 'That file type is not supported.', action: 'Upload a PNG or JPEG.' },
  no_approved_claims: {
    title: 'This Brand has no Approved Claims yet.',
    action: 'Add Approved Claims so Variants can make health claims.',
  },
  fix_loop_exhausted: {
    title: 'Some Findings remain after 3 rounds of Rewrites.',
    action: 'Review the remaining Findings by hand.',
  },
}
