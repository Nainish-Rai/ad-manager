import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../db/client'
import { adVersions, ads, destinationScans } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { DestinationScan } from '../destination'

/**
 * The Destination scans full Checks ran with (#8), so the Ad editor shows the latest one next to the
 * Destination URL field. Written by the Check-input builder; read by the editor.
 */

export type DestinationScansReason = CommonReason

/** The newest scan of any Ad Version of this Ad. Its URL may differ from the current one (stale). */
export type LatestDestinationScan =
  | { status: 'not_scanned' }
  | { status: 'scanned'; scan: DestinationScan; adVersionId: string; scannedAt: Date }

export async function recordDestinationScan(
  subject: { organizationId: string; adVersion: { id: string } },
  scan: DestinationScan,
): Promise<void> {
  await db.insert(destinationScans).values({
    organizationId: subject.organizationId,
    adVersionId: subject.adVersion.id,
    scan: scan as unknown as Record<string, unknown>,
  })
}

export const getLatestDestinationScanInput = z.object({ adId: z.string() })
export async function getLatestDestinationScan(
  actor: Actor,
  input: z.infer<typeof getLatestDestinationScanInput>,
): Promise<Result<LatestDestinationScan, DestinationScansReason>> {
  const [ad] = await db
    .select({ id: ads.id })
    .from(ads)
    .where(and(eq(ads.id, input.adId), eq(ads.organizationId, actor.organizationId)))
  if (!ad) return err('not_found')
  const [row] = await db
    .select({
      scan: destinationScans.scan,
      adVersionId: destinationScans.adVersionId,
      createdAt: destinationScans.createdAt,
    })
    .from(destinationScans)
    .innerJoin(adVersions, eq(adVersions.id, destinationScans.adVersionId))
    .where(eq(adVersions.adId, ad.id))
    .orderBy(desc(destinationScans.createdAt))
    .limit(1)
  if (!row) return ok({ status: 'not_scanned' })
  return ok({
    status: 'scanned',
    scan: row.scan as unknown as DestinationScan,
    adVersionId: row.adVersionId,
    scannedAt: row.createdAt,
  })
}
