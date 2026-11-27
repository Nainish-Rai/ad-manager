import { z } from 'zod'

import type { AiReason } from '../ai'
import { CHANNELS } from '../db/schema'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Briefs, Variants, hand-written Ads, Quick Checks and Rewrites (#1 stories 17-26, 33-34). */

export type StudioReason =
  | CommonReason
  | LifecycleReason
  | AiReason
  | 'character_limit_exceeded'
  | 'upload_too_large'
  | 'unsupported_file_type'
  | 'no_approved_claims'
  | 'fix_loop_exhausted'

export const VARIANTS_PER_BRIEF = 5
export const MAX_FIX_LOOP_ROUNDS = 3
export const QUICK_CHECK_DEBOUNCE_MS = 1500
export const MAX_CREATIVE_BYTES = 10 * 1024 * 1024

export const createBriefInput = z.object({
  brandId: z.string(),
  audience: z.string().trim().min(1),
  angle: z.string().trim().min(1),
  channel: z.enum(CHANNELS),
})
export async function createBrief(
  actor: Actor,
  input: z.infer<typeof createBriefInput>,
): Promise<Result<{ briefId: string }, StudioReason>> {
  return notImplemented()
}

export const generateVariantsInput = z.object({ briefId: z.string(), idempotencyKey: z.string() })
export async function generateVariants(
  actor: Actor,
  input: z.infer<typeof generateVariantsInput>,
): Promise<Result<{ adIds: string[] }, StudioReason>> {
  return notImplemented()
}

const adFields = z.record(z.string(), z.string())

export const createAdInput = z.object({
  brandId: z.string(),
  channel: z.enum(CHANNELS),
  fields: adFields,
  destinationUrl: z.url().optional(),
})
export async function createAd(
  actor: Actor,
  input: z.infer<typeof createAdInput>,
): Promise<Result<{ adId: string; adVersionId: string }, StudioReason>> {
  return notImplemented()
}

/** Any edit creates a new Ad Version and voids the prior Review (#1 story 47). */
export const editAdInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  fields: adFields,
  destinationUrl: z.url().optional(),
})
export async function editAd(
  actor: Actor,
  input: z.infer<typeof editAdInput>,
): Promise<Result<{ adVersionId: string }, StudioReason>> {
  return notImplemented()
}

export const uploadCreativeInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  file: z.instanceof(File),
})
export async function uploadCreative(
  actor: Actor,
  input: z.infer<typeof uploadCreativeInput>,
): Promise<Result<{ adVersionId: string }, StudioReason>> {
  return notImplemented()
}

/** Advisory only; never counts as the Verdict. */
export const runQuickCheckInput = z.object({ adId: z.string(), channel: z.enum(CHANNELS), fields: adFields })
export async function runQuickCheck(
  actor: Actor,
  input: z.infer<typeof runQuickCheckInput>,
): Promise<Result<{ checkId: string }, StudioReason>> {
  return notImplemented()
}

export const suggestRewritesInput = z.object({ findingId: z.string(), expectedAdVersionId: z.string() })
export async function suggestRewrites(
  actor: Actor,
  input: z.infer<typeof suggestRewritesInput>,
): Promise<Result<{ rewrites: { id: string; text: string }[] }, StudioReason>> {
  return notImplemented()
}

export const applyRewriteInput = z.object({
  findingId: z.string(),
  rewriteId: z.string(),
  expectedAdVersionId: z.string(),
})
export async function applyRewrite(
  actor: Actor,
  input: z.infer<typeof applyRewriteInput>,
): Promise<Result<{ adVersionId: string }, StudioReason>> {
  return notImplemented()
}
