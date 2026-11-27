import type { PerformanceReason } from '@/server/services/performance'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const performanceMessages: Record<PerformanceReason, UserMessage> = {
  ...commonMessages,
  csv_unrecognized_format: {
    title: 'We do not recognize that CSV.',
    action: 'Export it again from Meta Ads Manager or Google Ads.',
  },
  csv_no_matching_ads: {
    title: 'No rows in that CSV match your Ads.',
    action: 'Check you exported the right account.',
  },
}
