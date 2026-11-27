import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Exports of Approved Ad Versions only; every export is logged (#1 stories 56-58). */

export type ExportsReason = CommonReason | 'not_approved' | 'export_failed'

export const exportAdVersionInput = z.object({ adVersionId: z.string(), idempotencyKey: z.string() })
export async function exportAdVersion(
  actor: Actor,
  input: z.infer<typeof exportAdVersionInput>,
): Promise<Result<{ exportId: string }, ExportsReason>> {
  return notImplemented()
}

export const recordFieldCopyInput = z.object({ adVersionId: z.string(), field: z.string() })
export async function recordFieldCopy(
  actor: Actor,
  input: z.infer<typeof recordFieldCopyInput>,
): Promise<Result<{ exportId: string }, ExportsReason>> {
  return notImplemented()
}
