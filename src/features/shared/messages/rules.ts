import type { RulesReason } from '@/server/services/rules'

import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const rulesMessages: Record<RulesReason, UserMessage> = {
  ...commonMessages,
  ...aiMessages,
  rule_change_already_decided: {
    title: 'This Rule change was already decided.',
    action: 'Refresh the queue.',
  },
  policy_flag_unknown: { title: 'That Policy Flag does not exist.', action: 'Refresh and try again.' },
  rule_not_found: {
    title: 'The Rule this change edits is no longer in the current Rule Pack.',
    action: 'Reject it, or draft changes from the update again.',
  },
  rule_code_taken: {
    title: 'The current Rule Pack already has a Rule with this code.',
    action: 'Reject it, or draft changes from the update again.',
  },
  rule_change_invalid: {
    title: 'This drafted change cannot be applied to the Rule as it stands.',
    action: 'Reject it with a reason, or draft changes from the update again.',
  },
  draft_in_progress: {
    title: 'Rule changes are already being drafted from this update.',
    action: 'Wait a moment and refresh.',
  },
  no_text: {
    title: 'This update has no text to draft Rule changes from.',
    action: 'Open the source and draft a change by hand if it needs one.',
  },
  recheck_not_resumable: {
    title: 'This re-check is still running or already finished.',
    action: 'Refresh to see its progress.',
  },
}
