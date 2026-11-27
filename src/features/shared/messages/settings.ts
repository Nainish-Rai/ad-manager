import type { SettingsReason } from '@/server/services/settings'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const settingsMessages: Record<SettingsReason, UserMessage> = {
  ...commonMessages,
  member_already_exists: { title: 'That person is already a member.', action: 'Change their role instead.' },
  last_admin: {
    title: 'An Organization needs at least one Admin.',
    action: 'Make someone else Admin first.',
  },
  brand_name_taken: { title: 'A Brand with that name exists.', action: 'Choose another name.' },
  profile_incomplete: {
    title: 'The Product Profile is missing facts.',
    action: 'Fill in the highlighted facts, then confirm.',
  },
}
