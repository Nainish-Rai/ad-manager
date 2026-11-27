import { z } from 'zod'

import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #15: Dismissals. */

export type FindingsReason = CommonReason | LifecycleReason | 'missing_dismissal_reason'

/** S1 Findings can be dismissed only as wrong, never accepted as risk. Re-runs the Check. */
export const dismissFindingInput = z.object({
  findingId: z.string(),
  expectedAdVersionId: z.string(),
  reason: z.string().trim().min(1),
})
export async function dismissFinding(
  actor: Actor,
  input: z.infer<typeof dismissFindingInput>,
): Promise<Result<{ dismissalId: string }, FindingsReason>> {
  return notImplemented()
}
