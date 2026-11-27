import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #22: performance CSV import and Variant ranking. */

export type PerformanceReason = CommonReason | 'csv_unrecognized_format' | 'csv_no_matching_ads'

export const importPerformanceCsvInput = z.object({
  platform: z.enum(['meta', 'google_search']),
  file: z.instanceof(File),
})
export async function importPerformanceCsv(
  actor: Actor,
  input: z.infer<typeof importPerformanceCsvInput>,
): Promise<Result<{ matchedAdCount: number }, PerformanceReason>> {
  return notImplemented()
}
