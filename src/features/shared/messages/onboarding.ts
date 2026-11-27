import type { OnboardingReason } from '@/server/services/onboarding'

import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const onboardingMessages: Record<OnboardingReason, UserMessage> = {
  ...commonMessages,
  ...aiMessages,
  forbidden_role: {
    title: 'Only an Admin sets up onboarding.',
    action: 'Ask your Admin to finish it, or go to the dashboard.',
  },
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
  stale_version: {
    title: 'Someone changed this Product Profile since you opened it.',
    action: 'Reload to see the latest facts, then confirm again.',
  },
  profile_incomplete: {
    title: 'Some Product Profile facts are still missing.',
    action: 'We saved what you entered. Fill in the facts marked missing, then confirm.',
  },
  no_check_yet: {
    title: 'There is no Check to work from yet.',
    action: 'Scan your homepage, paste an ad or try the sample first.',
  },
}
