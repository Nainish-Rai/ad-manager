import { after } from 'next/server'

import type { Actor } from '../domain/roles'
import { runFullCheck, submitAdVersion, type QueuedCheck } from '../services/ads'

/**
 * The full Check on submit (#5). Runs after the response, so the Marketer can leave and come back: the
 * Check's status (queued → running → completed or failed) is persisted and the editor re-reads it.
 *
 * Each step is idempotent: `runFullCheck` returns the stored outcome for a repeated key, and the follow-up
 * submit carries its own key. An interrupted run leaves the Check queued or running; after
 * FULL_CHECK_STALL_MS the editor offers a retry (`retryFullCheck`).
 */

const SYSTEM = { kind: 'system', workflow: 'full_check' } as const

export type FullCheckJob = {
  adId: string
  check: QueuedCheck
  /** Set when the Marketer pressed Submit: a Compliant result goes straight on to In review. */
  submittedBy?: Actor
}

export function enqueueFullCheck(job: FullCheckJob): void {
  after(() => runFullCheckWorkflow(job))
}

async function runFullCheckWorkflow(job: FullCheckJob): Promise<void> {
  const checked = await runFullCheck(SYSTEM, {
    adVersionId: job.check.adVersionId,
    idempotencyKey: job.check.idempotencyKey,
  })
  if (!checked.ok || checked.value.verdict !== 'compliant_review_pending' || !job.submittedBy) return
  await submitAdVersion(job.submittedBy, {
    adId: job.adId,
    expectedAdVersionId: job.check.adVersionId,
    justifications: [],
    idempotencyKey: `${job.check.idempotencyKey}:send-to-review`,
  })
}
