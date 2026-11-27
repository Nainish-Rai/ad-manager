import type { AdsReason } from '@/server/services/ads'

import { lifecycleMessages } from './lifecycle'
import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const adsMessages: Record<AdsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  character_limit_exceeded: {
    title: 'A field is over its character limit.',
    action: 'Shorten the highlighted field.',
  },
  check_failed: { title: 'The Check could not finish.', action: 'Run it again.' },
  required_field_missing: {
    title: 'Some required fields are empty.',
    action: 'Fill in every required field, save, then submit.',
  },
}
