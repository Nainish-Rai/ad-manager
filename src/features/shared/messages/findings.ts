import type { FindingsReason } from '@/server/services/findings'

import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const findingsMessages: Record<FindingsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  missing_dismissal_reason: {
    title: 'A Dismissal needs a reason.',
    action: 'Say why this Finding is wrong.',
  },
}
