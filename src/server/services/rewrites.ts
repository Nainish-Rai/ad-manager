import { z } from 'zod'

import type { AiReason } from '../ai'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #12: Rewrites for Findings, each re-checked to add no new Findings. */

export type RewritesReason = CommonReason | LifecycleReason | AiReason | 'no_safe_rewrite'

export const suggestRewritesInput = z.object({ findingId: z.string(), expectedAdVersionId: z.string() })
export async function suggestRewrites(
  actor: Actor,
  input: z.infer<typeof suggestRewritesInput>,
): Promise<Result<{ rewrites: { id: string; text: string }[] }, RewritesReason>> {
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
): Promise<Result<{ adVersionId: string }, RewritesReason>> {
  return notImplemented()
}
