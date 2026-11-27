import { requireActor } from '@/server/auth'
import { getAdAuditTrail, type AuditTrail } from '@/server/services/audit'
import {
  getAdReviewOutcomes,
  getReviewQueue,
  getReviewWorkspace,
  type ReviewOutcome,
  type ReviewQueueItem,
  type ReviewWorkspace,
} from '@/server/services/reviews-queries'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** Builds each Reviews screen's async state from the queries, so pages stay routes only. */

export async function reviewQueueState(): Promise<AsyncState<readonly ReviewQueueItem[]>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.reviews[actor.reason] }
  const queue = await getReviewQueue(actor.value)
  if (!queue.ok) {
    return queue.reason === 'forbidden_role'
      ? { status: 'denied', message: QUEUE_FOR_REVIEWERS }
      : { status: 'error', message: messages.reviews[queue.reason] }
  }
  return queue.value.length === 0 ? { status: 'empty' } : { status: 'success', data: queue.value }
}

const QUEUE_FOR_REVIEWERS = {
  title: 'The review queue is for Reviewers.',
  action: 'Open an Ad from Ads to see its Review outcomes.',
}

/** Stale when the Ad Version on screen was superseded by an edit while it was open. */
export async function reviewWorkspaceState(adVersionId: string): Promise<AsyncState<ReviewWorkspace>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.reviews[actor.reason] }
  const workspace = await getReviewWorkspace(actor.value, adVersionId)
  if (!workspace.ok) {
    return workspace.reason === 'forbidden_role'
      ? { status: 'denied', message: QUEUE_FOR_REVIEWERS }
      : { status: 'error', message: messages.reviews[workspace.reason] }
  }
  const { currency } = workspace.value
  return currency.status === 'superseded'
    ? {
        status: 'stale',
        data: workspace.value,
        reason: `the Marketer saved Ad Version ${currency.currentNumber} after this one`,
      }
    : { status: 'success', data: workspace.value }
}

export async function adReviewOutcomesState(adId: string): Promise<AsyncState<readonly ReviewOutcome[]>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.reviews[actor.reason] }
  const outcomes = await getAdReviewOutcomes(actor.value, adId)
  if (!outcomes.ok) return { status: 'error', message: messages.reviews[outcomes.reason] }
  return outcomes.value.length === 0 ? { status: 'empty' } : { status: 'success', data: outcomes.value }
}

export async function auditTrailState(adId: string): Promise<AsyncState<AuditTrail>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.reviews[actor.reason] }
  const trail = await getAdAuditTrail(actor.value, adId)
  if (!trail.ok) return { status: 'error', message: messages.reviews[trail.reason] }
  return trail.value.entries.length === 0 ? { status: 'empty' } : { status: 'success', data: trail.value }
}
