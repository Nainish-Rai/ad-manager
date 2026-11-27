import type { PerformanceReason } from '@/server/services/performance'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const performanceMessages: Record<PerformanceReason, UserMessage> = {
  ...commonMessages,
  csv_unrecognized_format: {
    title: 'We do not recognize that file as a Meta or Google performance CSV.',
    action:
      'Export the ad-level report again from Meta Ads Manager or Google Ads as CSV, with Ad name or Ad ID, impressions, clicks and spend.',
  },
  csv_no_matching_ads: {
    title: 'No rows in that CSV match your Ads.',
    action: 'Check you exported the right account, and that the report is broken down by ad.',
  },
  csv_too_large: {
    title: 'That CSV is too large.',
    action: 'Export a shorter date range (up to 5 MB and 20,000 rows) and import it again.',
  },
  csv_no_rows: {
    title: 'That CSV has a header but no rows.',
    action: 'Pick a date range with delivery and export it again.',
  },
}
