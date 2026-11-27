import type { AccountReason } from '@/server/auth'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const accountMessages: Record<AccountReason, UserMessage> = {
  ...commonMessages,
  email_taken: { title: 'An account with this email already exists.', action: 'Sign in instead.' },
  invalid_credentials: {
    title: 'That email and password do not match.',
    action: 'Check them and try again.',
  },
  weak_password: { title: 'That password is too short.', action: 'Use at least 8 characters.' },
  organization_not_created: {
    title: 'Your account exists, but we could not create your Organization.',
    action: 'Enter its name again to finish.',
  },
}
