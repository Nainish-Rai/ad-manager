import type { RewritesReason } from '@/server/services/rewrites'

import { adsMessages } from './ads'
import type { UserMessage } from './types'

export const rewritesMessages: Record<RewritesReason, UserMessage> = {
  ...adsMessages,
  stale_version: {
    title: 'The Ad changed since these Rewrites were suggested.',
    action: 'Reload the latest Ad Version and ask for Rewrites again.',
  },
  no_safe_rewrite: {
    title: 'We could not find a Rewrite that adds no new Findings.',
    action: 'Edit this span by hand.',
  },
  not_rewritable: {
    title: 'Rewrites only cover the Ad copy.',
    action: 'Change the image or Destination by hand.',
  },
}
