import { z } from 'zod'

import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Reviews with re-authenticated signatures, and Dismissals (#1 stories 48-55). */

export type ReviewsReason =
  CommonReason | LifecycleReason | 'reauth_failed' | 'missing_comment' | 'missing_dismissal_reason'

export const SIGNATURE_MEANING = 'I reviewed this Ad Version and approve it for use.'

export const approveAdVersionInput = z.object({
  adVersionId: z.string(),
  password: z.string().min(1),
  comment: z.string().trim().optional(),
  idempotencyKey: z.string(),
})
export async function approveAdVersion(
  actor: Actor,
  input: z.infer<typeof approveAdVersionInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return notImplemented()
}

export const requestChangesInput = z.object({ adVersionId: z.string(), comment: z.string().trim().min(1) })
export async function requestChanges(
  actor: Actor,
  input: z.infer<typeof requestChangesInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return notImplemented()
}

export const rejectAdVersionInput = z.object({ adVersionId: z.string(), comment: z.string().trim().min(1) })
export async function rejectAdVersion(
  actor: Actor,
  input: z.infer<typeof rejectAdVersionInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return notImplemented()
}

/** S1 Findings can be dismissed only as wrong, never accepted as risk. Re-runs the Check. */
export const dismissFindingInput = z.object({
  findingId: z.string(),
  expectedAdVersionId: z.string(),
  reason: z.string().trim().min(1),
})
export async function dismissFinding(
  actor: Actor,
  input: z.infer<typeof dismissFindingInput>,
): Promise<Result<{ dismissalId: string }, ReviewsReason>> {
  return notImplemented()
}
