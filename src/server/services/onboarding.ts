import { z } from 'zod'

import type { AiReason } from '../ai'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** First-run value: homepage scan, sample Check and inviting a Reviewer (#1 stories 1-7). */

export type OnboardingReason =
  | CommonReason
  | AiReason
  | 'destination_unreachable'
  | 'destination_blocked'
  | 'destination_no_text'
  | 'destination_timed_out'
  | 'member_already_exists'

export const scanHomepageInput = z.object({ url: z.url(), idempotencyKey: z.string() })
export async function scanHomepage(
  actor: Actor,
  input: z.infer<typeof scanHomepageInput>,
): Promise<Result<{ checkId: string }, OnboardingReason>> {
  return notImplemented()
}

export const runSampleCheckInput = z.object({
  text: z.string().trim().min(1).optional(),
  useSampleAd: z.literal(true).optional(),
  idempotencyKey: z.string(),
})
export async function runSampleCheck(
  actor: Actor,
  input: z.infer<typeof runSampleCheckInput>,
): Promise<Result<{ checkId: string }, OnboardingReason>> {
  return notImplemented()
}

export const inviteReviewerInput = z.object({ email: z.email() })
export async function inviteReviewer(
  actor: Actor,
  input: z.infer<typeof inviteReviewerInput>,
): Promise<Result<{ invitationId: string }, OnboardingReason>> {
  return notImplemented()
}
