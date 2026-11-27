import type { ReviewsReason } from '@/server/services/reviews'

import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const reviewsMessages: Record<ReviewsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  reauth_failed: { title: 'That password is not correct.', action: 'Enter your password again to sign.' },
  missing_comment: {
    title: 'Add a comment so the Marketer knows what to change.',
    action: 'Write a short comment.',
  },
  missing_dismissal_reason: {
    title: 'A Dismissal needs a reason.',
    action: 'Say why this Finding is wrong.',
  },
}
