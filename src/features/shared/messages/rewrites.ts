import type { RewritesReason } from '@/server/services/rewrites'

import { lifecycleMessages } from './lifecycle'
import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const rewritesMessages: Record<RewritesReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  no_safe_rewrite: {
    title: 'We could not find a Rewrite that adds no new Findings.',
    action: 'Edit this span by hand.',
  },
}
