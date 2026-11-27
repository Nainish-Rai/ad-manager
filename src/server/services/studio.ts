import { z } from 'zod'

import type { AiReason } from '../ai'
import { CHANNELS } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #17: Brief to Variants with approved-claims-only generation. */

export type StudioReason = CommonReason | AiReason | 'no_approved_claims' | 'fix_loop_exhausted'

export const VARIANTS_PER_BRIEF = 5
export const MAX_FIX_LOOP_ROUNDS = 3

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
