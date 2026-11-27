import type { LifecycleReason } from '@/server/domain/lifecycle'

import type { UserMessage } from './types'

export const lifecycleMessages: Record<LifecycleReason, UserMessage> = {
  invalid_transition: {
    title: 'That action does not apply to this Ad now.',
    action: 'Refresh to see its current state.',
  },
  forbidden_role: { title: 'Your role cannot do this.', action: 'Ask an Admin if you need access.' },
  author_cannot_review: {
    title: 'You authored this Ad Version, so you cannot review it.',
    action: 'Another Reviewer must decide on it.',
  },
  check_in_progress: { title: 'A Check is running on this Ad.', action: 'Wait for it to finish.' },
  not_checked: {
    title: 'This Ad Version has not been checked.',
    action: 'Run a full Check before submitting.',
  },
  blocked_cannot_submit: {
    title: 'This Ad is Blocked by an S1 Finding.',
    action: 'Apply a Rewrite or edit the Ad to remove it.',
  },
  missing_justification: {
    title: 'Every Finding needs a Justification before you submit.',
    action: 'Add a Justification to each open Finding.',
  },
  check_incomplete: {
    title: 'The last Check could not run every check, so there is no Verdict yet.',
    action: 'Run the Check again before submitting.',
  },
  awaiting_recheck: {
    title: 'The Rule Packs changed since this Ad was approved.',
    action: 'Wait for the re-check to finish; it decides whether the Ad goes back to review.',
  },
  already_submitted: { title: 'This Ad Version is already in review.', action: 'Wait for the Reviewer.' },
  already_approved: {
    title: 'This Ad Version is already Approved.',
    action: 'Edit the Ad to start a new Ad Version.',
  },
  not_in_review: {
    title: 'This Ad Version is not waiting for a Review.',
    action: 'Refresh to see its current state.',
  },
}
