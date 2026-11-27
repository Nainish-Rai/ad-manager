import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #20: export of Product Profiles, Approved Claims and the audit trail (#1 story 70). */

export type DataExportReason = CommonReason | 'export_failed'

export const exportOrganizationDataInput = z.object({ idempotencyKey: z.string() })
export async function exportOrganizationData(
  actor: Actor,
  input: z.infer<typeof exportOrganizationDataInput>,
): Promise<Result<{ exportId: string }, DataExportReason>> {
  return notImplemented()
}
