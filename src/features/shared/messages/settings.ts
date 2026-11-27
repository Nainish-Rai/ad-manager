import type { SettingsReason } from '@/server/services/settings'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const settingsMessages: Record<SettingsReason, UserMessage> = {
  ...commonMessages,
  member_already_exists: { title: 'That person is already a member.', action: 'Change their role instead.' },
  already_in_organization: {
    title: 'That person already belongs to another Organization.',
    action: 'Each person belongs to one Organization for now.',
  },
  last_admin: {
    title: 'An Organization needs at least one Admin.',
    action: 'Make someone else Admin first.',
  },
}
