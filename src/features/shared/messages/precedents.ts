import type { PrecedentsReason } from '@/server/services/precedents'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const precedentsMessages: Record<PrecedentsReason, UserMessage> = {
  ...commonMessages,
  source_unreachable: {
    title: 'fda.gov could not be reached.',
    action: 'Nothing was stored. Try the run again in a few minutes.',
  },
  source_format_changed: {
    title: 'The FDA letter listing changed its format.',
    action: 'No letters were read from it. The scraper needs updating before the next run.',
  },
}
