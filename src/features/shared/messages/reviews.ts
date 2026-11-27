import type { ReviewsReason } from '@/server/services/reviews'

import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const reviewsMessages: Record<ReviewsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  session_expired: {
    title: 'Your session expired before the decision was recorded. Nothing was signed.',
    action: 'Sign in again, then come back to this Ad Version to decide.',
  },
  stale_version: {
    title: 'The Marketer saved a new Ad Version while you were reviewing. Nothing was signed.',
    action: 'Open the latest Ad Version and review it instead.',
  },
  reauth_failed: {
    title: 'That password is not correct. Nothing was signed.',
    action: 'Enter your password again to sign.',
  },
  missing_comment: {
    title: 'Add a comment so the Marketer knows what to change.',
    action: 'Write a short comment.',
  },
}
