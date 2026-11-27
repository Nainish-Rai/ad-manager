import type { AdsReason } from '@/server/services/ads'

import { aiMessages } from './ai'
import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const adsMessages: Record<AdsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  check_failed: { title: 'The Check could not finish.', action: 'Run it again.' },
  csv_unrecognized_format: {
    title: 'We do not recognize that CSV.',
    action: 'Export it again from Meta Ads Manager or Google Ads.',
  },
  csv_no_matching_ads: {
    title: 'No rows in that CSV match your Ads.',
    action: 'Check you exported the right account.',
  },
}
