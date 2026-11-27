import type { AdminReason } from '@/server/services/admin'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const adminMessages: Record<AdminReason, UserMessage> = {
  ...commonMessages,
  rule_change_already_decided: {
    title: 'This Rule change was already decided.',
    action: 'Refresh the queue.',
  },
  policy_flag_unknown: { title: 'That Policy Flag does not exist.', action: 'Refresh and try again.' },
}
