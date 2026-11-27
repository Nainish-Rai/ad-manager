import type { FindingsReason } from '@/server/services/findings'

import { lifecycleMessages } from './lifecycle'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const findingsMessages: Record<FindingsReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  missing_dismissal_reason: {
    title: 'A Dismissal needs a reason.',
    action: 'Say why this Finding is wrong.',
  },
  already_dismissed: {
    title: 'This Finding is already dismissed.',
    action: 'Refresh to see who dismissed it and why.',
  },
  stale_version: {
    title: 'The Marketer saved a new Ad Version, so this Finding no longer applies. Nothing was dismissed.',
    action: 'Open the latest Ad Version and review its Findings instead.',
  },
  author_cannot_review: {
    title: 'You authored this Ad Version, so you cannot dismiss its Findings.',
    action: 'Another Reviewer must decide on them.',
  },
  forbidden_role: {
    title: 'Only a Reviewer can dismiss a Finding.',
    action: 'Ask a Reviewer to look at it.',
  },
}
