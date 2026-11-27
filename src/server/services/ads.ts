import { z } from 'zod'

import type { AiReason } from '../ai'
import { CHANNELS } from '../db/schema'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'

/** Owned by #5: the Ad editor, lifecycle services, Quick Check and the full Check on submit. */

export type AdsReason =
  CommonReason | LifecycleReason | AiReason | 'character_limit_exceeded' | 'check_failed'

export const QUICK_CHECK_DEBOUNCE_MS = 1500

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
): Promise<Result<{ adId: string; adVersionId: string }, AdsReason>> {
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
): Promise<Result<{ adVersionId: string }, AdsReason>> {
  return notImplemented()
}

/** Advisory only; never counts as the Verdict. */
export const runQuickCheckInput = z.object({ adId: z.string(), channel: z.enum(CHANNELS), fields: adFields })
export async function runQuickCheck(
  actor: Actor,
  input: z.infer<typeof runQuickCheckInput>,
): Promise<Result<{ checkId: string }, AdsReason>> {
  return notImplemented()
}

export const runFullCheckInput = z.object({ adVersionId: z.string(), idempotencyKey: z.string() })
/** Called by the full-Check workflow; the result is saved with the Ad Version. */
export async function runFullCheck(
  actor: Actor | SystemActor,
  input: z.infer<typeof runFullCheckInput>,
): Promise<Result<{ checkId: string }, AdsReason>> {
  return notImplemented()
}

export const submitAdVersionInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  justifications: z.array(z.object({ findingId: z.string(), text: z.string().trim().min(1) })),
  idempotencyKey: z.string(),
})
export async function submitAdVersion(
  actor: Actor,
  input: z.infer<typeof submitAdVersionInput>,
): Promise<Result<{ adVersionId: string }, AdsReason>> {
  return notImplemented()
}
