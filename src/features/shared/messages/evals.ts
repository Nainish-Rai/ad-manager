import type { EvalsReason } from '@/server/services/evals'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const evalsMessages: Record<EvalsReason, UserMessage> = {
  ...commonMessages,
  stale_version: {
    title: 'Someone reviewed this example after you opened it.',
    action: 'The list is refreshed; check the new label before deciding again.',
  },
  nothing_scraped: {
    title: 'No FDA letters have been scraped yet.',
    action: 'Run the scraper on the FDA letters page (or `pnpm scrape:fda`) first.',
  },
  not_prelabeled: {
    title: 'This example has no AI label yet.',
    action: 'Wait for pre-labeling to finish, or retry it, before accepting.',
  },
  nothing_to_export: {
    title: 'No accepted or fixed examples to export yet.',
    action: 'Review some examples first; rejected and unreviewed ones are never exported.',
  },
}
