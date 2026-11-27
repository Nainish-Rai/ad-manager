import { requireActor } from '@/server/auth'
import {
  getPerformance,
  PERFORMANCE_STALE_AFTER_MS,
  type PerformanceView,
} from '@/server/services/performance'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** Empty without Ads, since there is nothing to match a CSV to; stale when no CSV came in for a week. */
export async function performanceState(): Promise<AsyncState<PerformanceView>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.performance[actor.reason] }
  const view = await getPerformance(actor.value)
  if (!view.ok) {
    return view.reason === 'forbidden_role'
      ? { status: 'denied', message: messages.performance.forbidden_role }
      : { status: 'error', message: messages.performance[view.reason] }
  }
  if (view.value.adCount === 0) return { status: 'empty' }
  const latest = view.value.latestImport
  if (
    latest.status === 'imported' &&
    Date.now() - latest.summary.importedAt.getTime() > PERFORMANCE_STALE_AFTER_MS
  ) {
    return {
      status: 'stale',
      data: view.value,
      reason: 'the newest performance CSV was imported more than a week ago',
    }
  }
  return { status: 'success', data: view.value }
}
