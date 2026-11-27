import { z } from 'zod'

import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #11: the review queue, re-authenticated signatures and the audit trail. */

export type ReviewsReason = CommonReason | LifecycleReason | 'reauth_failed' | 'missing_comment'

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
