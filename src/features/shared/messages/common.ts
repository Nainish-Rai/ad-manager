import type { CommonReason } from '@/server/domain/reasons'

import type { UserMessage } from './types'

export const commonMessages: Record<CommonReason, UserMessage> = {
  unauthenticated: { title: 'You are signed out.', action: 'Sign in to continue.' },
  session_expired: { title: 'Your session expired.', action: 'Sign in again; your work is saved.' },
  no_organization: {
    title: 'You are not in an Organization yet.',
    action: 'Create one or ask an Admin to invite you.',
  },
  forbidden_role: { title: 'Your role cannot do this.', action: 'Ask an Admin if you need access.' },
  not_operator: {
    title: 'Only our operations team can do this.',
    action: 'Contact support if you need a Rule change.',
  },
  not_implemented: { title: 'This is not built yet.', action: 'It arrives in a later release.' },
  invalid_input: {
    title: 'Some fields need attention.',
    action: 'Check the highlighted fields and try again.',
  },
  not_found: { title: 'We could not find that.', action: 'It may have been removed. Go back and refresh.' },
  stale_version: {
    title: 'Someone changed this since you opened it.',
    action: 'Reload to see the latest Ad Version, then try again.',
  },
}
