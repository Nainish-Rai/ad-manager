import { z } from 'zod'

import type { AiReason } from '../ai'
import { REGULATORY_SOURCES } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'

/** The Regulatory Radar: watched products and the daily ingest (#1 stories 8, 59-60, 65). */

export type RadarReason = CommonReason | AiReason | 'source_unreachable' | 'source_format_changed'

export const chooseRadarWatchesInput = z.object({ topics: z.array(z.string().trim().min(1)) })
export async function chooseRadarWatches(
  actor: Actor,
  input: z.infer<typeof chooseRadarWatchesInput>,
): Promise<Result<{ topics: string[] }, RadarReason>> {
  return notImplemented()
}

export const ingestRegulatorySourceInput = z.object({
  source: z.enum(REGULATORY_SOURCES),
  since: z.date(),
  idempotencyKey: z.string(),
})
export async function ingestRegulatorySource(
  actor: SystemActor,
  input: z.infer<typeof ingestRegulatorySourceInput>,
): Promise<Result<{ fetched: number; duplicates: number; failed: number }, RadarReason>> {
  return notImplemented()
}
