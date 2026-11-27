import type { NotificationsReason } from '@/server/services/notifications'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const notificationsMessages: Record<NotificationsReason, UserMessage> = {
  ...commonMessages,
  not_found: {
    title: 'That notification is no longer in your inbox.',
    action: 'Reload the inbox to see your current notifications.',
  },
}
