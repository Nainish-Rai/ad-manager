import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import { db } from '../db/client'
import { adVersions, ads, auditLog, reviews } from '../db/schema'
import { transition, type LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState } from '../domain/states'
import { readCreativeImage, type ImageReading } from './creatives-reading'
import {
  getStoredImage,
  organizationOfStoredImage,
  removeStoredImage,
  storeCreativeImage,
  type StoredImage,
} from './creatives-storage'

/** Owned by #9: image creatives, text in image and before/after detection. */

export type CreativesReason =
  | CommonReason
  | LifecycleReason
  | AiReason
  | 'upload_too_large'
  | 'unsupported_file_type'
  | 'image_not_supported_for_channel'

export { CREATIVE_MEDIA_TYPES, MAX_CREATIVE_BYTES } from './creatives-limits'
export { imageCheckInput, type ImageReading, type ImageReadingGap } from './creatives-reading'

export const uploadCreativeInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  file: z.instanceof(File),
})
/** Attach an image to an Ad. Like any edit it creates a new Ad Version and voids a pending Review. */
export async function uploadCreative(
  actor: Actor,
  input: z.infer<typeof uploadCreativeInput>,
): Promise<Result<{ adVersionId: string; imagePath: string }, CreativesReason>> {
  const parsed = uploadCreativeInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const current = await getCurrentAdVersion(actor.organizationId, parsed.data.adId)
  if (!current) return err('not_found')
  if (current.version.id !== parsed.data.expectedAdVersionId) return err('stale_version')
  if (current.ad.channel !== 'meta') return err('image_not_supported_for_channel')
  const next = transition(
    { state: current.ad.state, authorId: current.version.authorId },
    { type: 'edit' },
    { kind: 'member', userId: actor.userId, role: actor.role },
  )
  if (!next.ok) return next
  const stored = await storeCreativeImage(actor.organizationId, parsed.data.file)
  if (!stored.ok) return stored
  const saved = await saveVersionWithImage(actor, current, next.value, stored.value)
  if (!saved.ok) await removeStoredImage(stored.value.path)
  return saved
}

export const getCreativeImageInput = z.object({ path: z.string() })
/** The bytes of an image creative in the actor's Organization, for the image route. */
export async function getCreativeImage(
  actor: Actor,
  input: z.infer<typeof getCreativeImageInput>,
): Promise<Result<StoredImage, CreativesReason>> {
  if (organizationOfStoredImage(input.path) !== actor.organizationId) return err('not_found')
  return getStoredImage(input.path)
}

export const getCreativeReadingInput = z.object({ path: z.string() })
/** What the vision model read in an image creative. Reading failures are part of the value, not a Reason. */
export async function getCreativeReading(
  actor: Actor,
  input: z.infer<typeof getCreativeReadingInput>,
): Promise<Result<ImageReading, CreativesReason>> {
  if (organizationOfStoredImage(input.path) !== actor.organizationId) return err('not_found')
  return ok(await readCreativeImage(input.path))
}

type CurrentAdVersion = {
  ad: { id: string; state: AdState; channel: 'meta' | 'google_search'; currentVersionNumber: number }
  version: typeof adVersions.$inferSelect
}

async function getCurrentAdVersion(
  organizationId: string,
  adId: string,
): Promise<CurrentAdVersion | undefined> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(ads)
    .innerJoin(adVersions, eq(adVersions.adId, ads.id))
    .where(and(eq(ads.id, adId), eq(ads.organizationId, organizationId)))
    .orderBy(desc(adVersions.versionNumber))
    .limit(1)
  return row
}

async function saveVersionWithImage(
  actor: Actor,
  current: CurrentAdVersion,
  state: AdState,
  image: StoredImage,
): Promise<Result<{ adVersionId: string; imagePath: string }, 'stale_version'>> {
  const versionNumber = current.version.versionNumber + 1
  const adVersionId = crypto.randomUUID()
  try {
    await db.transaction(async (tx) => {
      await tx.insert(adVersions).values({
        id: adVersionId,
        organizationId: actor.organizationId,
        adId: current.ad.id,
        versionNumber,
        origin: 'manual',
        fields: current.version.fields,
        imagePath: image.path,
        destinationUrl: current.version.destinationUrl,
        authorId: actor.userId,
      })
      await tx
        .update(ads)
        .set({ state, currentVersionNumber: versionNumber })
        .where(eq(ads.id, current.ad.id))
      await tx
        .update(reviews)
        .set({ state: 'void' })
        .where(and(eq(reviews.adVersionId, current.version.id), eq(reviews.state, 'pending')))
      await tx.insert(auditLog).values({
        organizationId: actor.organizationId,
        actorKind: 'member',
        actorId: actor.userId,
        action: 'creative_uploaded',
        subjectType: 'ad_version',
        subjectId: adVersionId,
        details: { adId: current.ad.id, versionNumber, imagePath: image.path },
      })
    })
    return ok({ adVersionId, imagePath: image.path })
  } catch (error) {
    // Two saves raced for the same version number; the unique index lets only one win.
    if (isUniqueViolation(error)) return err('stale_version')
    throw new Error('Could not save the Ad Version with its image', { cause: error })
  }
}

function isUniqueViolation(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : ''
  return text.includes('UNIQUE constraint failed')
}
