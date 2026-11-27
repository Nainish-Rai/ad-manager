import { z } from 'zod'

import type { AiReason } from '../ai'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'

/** Full Checks, submission and performance import (#1 stories 27, 43-47, 66). */

export type AdsReason =
  | CommonReason
  | LifecycleReason
  | AiReason
  | 'check_failed'
  | 'csv_unrecognized_format'
  | 'csv_no_matching_ads'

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

export const importPerformanceCsvInput = z.object({
  platform: z.enum(['meta', 'google_search']),
  file: z.instanceof(File),
})
export async function importPerformanceCsv(
  actor: Actor,
  input: z.infer<typeof importPerformanceCsvInput>,
): Promise<Result<{ matchedAdCount: number }, AdsReason>> {
  return notImplemented()
}
