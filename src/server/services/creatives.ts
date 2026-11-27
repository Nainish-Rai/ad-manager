import { z } from 'zod'

import type { AiReason } from '../ai'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #9: image creatives, text in image and before/after detection. */

export type CreativesReason =
  CommonReason | LifecycleReason | AiReason | 'upload_too_large' | 'unsupported_file_type'

export const MAX_CREATIVE_BYTES = 10 * 1024 * 1024

export const uploadCreativeInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  file: z.instanceof(File),
})
export async function uploadCreative(
  actor: Actor,
  input: z.infer<typeof uploadCreativeInput>,
): Promise<Result<{ adVersionId: string }, CreativesReason>> {
  return notImplemented()
}
