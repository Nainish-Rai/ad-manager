import type { OnboardingReason } from '@/server/services/onboarding'

import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const onboardingMessages: Record<OnboardingReason, UserMessage> = {
  ...commonMessages,
  ...aiMessages,
  destination_unreachable: {
    title: 'We could not reach that site.',
    action: 'Check the URL, or paste an ad instead.',
  },
  destination_blocked: {
    title: 'That site blocked our scan.',
    action: 'Paste an ad or try the sample instead.',
  },
  destination_no_text: {
    title: 'That page has no readable text.',
    action: 'Paste an ad or try the sample instead.',
  },
  destination_timed_out: {
    title: 'That site took too long to load.',
    action: 'Try again, or paste an ad instead.',
  },
  member_already_exists: { title: 'That person is already a member.', action: 'Invite someone else.' },
}
