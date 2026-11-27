import { and, asc, eq, inArray, max } from 'drizzle-orm'
import { z } from 'zod'

import {
  skippedProfileChecks,
  type ProductProfileFact,
  type ProductProfileFacts,
  type SkippedProfileCheck,
} from '../compliance'
import { db } from '../db/client'
import { ads, adVersions, auditLog, brands, checks, habitEvents, productProfiles } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

export type { ProductProfileFact, ProfileCheckerId } from '../compliance'

/** Owned by #6: Brands and Product Profiles (#1 stories 9, 12). Everyone reads; only an Admin changes them. */

export type BrandsReason = CommonReason | 'brand_name_taken' | 'profile_incomplete'

const BRAND_NAME_MAX_LENGTH = 80

/** Facts in the order the Product Profile shows them. */
export const PRODUCT_PROFILE_FACTS = [
  'prescription',
  'compounded',
  'compoundingPharmacy',
  'activeIngredient',
  'relatedBrandNameDrug',
  'certificationStatus',
  'requiredDisclosures',
  'safetyInformation',
] as const satisfies readonly ProductProfileFact[]

export type ProductProfileStatus = 'incomplete' | 'complete'

export type BrandSummary = {
  id: string
  name: string
  profileStatus: ProductProfileStatus
  missing: readonly ProductProfileFact[]
}

/** When the Product Profile last changed, and how many Ads have a Check from before that change. */
export type ProfileStaleness =
  { status: 'no_checks' } | { status: 'current' } | { status: 'stale'; staleAdCount: number }

export type BrandDetail = {
  id: string
  name: string
  canEdit: boolean
  profile: {
    id: string
    version: number
    status: ProductProfileStatus
    facts: Partial<ProductProfileFacts>
    missing: readonly ProductProfileFact[]
    skippedChecks: readonly SkippedProfileCheck[]
    confirmation: { status: 'unconfirmed' } | { status: 'confirmed'; at: Date }
    changedAt: Date
    staleness: ProfileStaleness
  }
}

/** The Product Profile as a Check reads it (#5 builds `CheckInput.productProfile` from this). */
export type ProductProfileForCheck = {
  facts: Partial<ProductProfileFacts>
  missing: readonly ProductProfileFact[]
  changedAt: Date
}

type ProfileRow = typeof productProfiles.$inferSelect

// Queries

export async function getBrands(actor: Actor): Promise<Result<BrandSummary[], BrandsReason>> {
  const rows = await db
    .select({ brand: brands, profile: productProfiles })
    .from(brands)
    .innerJoin(productProfiles, eq(productProfiles.brandId, brands.id))
    .where(eq(brands.organizationId, actor.organizationId))
    .orderBy(asc(brands.name))
  return ok(
    rows.map(({ brand, profile }) => ({
      id: brand.id,
      name: brand.name,
      profileStatus: profile.status,
      missing: missingFacts(factsOf(profile)),
    })),
  )
}

export const getBrandInput = z.object({ brandId: z.string().min(1) })
export async function getBrand(
  actor: Actor,
  input: z.infer<typeof getBrandInput>,
): Promise<Result<BrandDetail, BrandsReason>> {
  const found = await getBrandWithProfile(actor.organizationId, input.brandId)
  if (!found) return err('not_found')
  const { brand, profile } = found
  const facts = factsOf(profile)
  return ok({
    id: brand.id,
    name: brand.name,
    canEdit: actor.role === 'admin',
    profile: {
      id: profile.id,
      version: profile.version,
      status: profile.status,
      facts,
      missing: missingFacts(facts),
      skippedChecks: skippedProfileChecks(facts),
      confirmation: profile.confirmedAt
        ? { status: 'confirmed', at: profile.confirmedAt }
        : { status: 'unconfirmed' },
      changedAt: profile.updatedAt,
      staleness: await getProfileStaleness(brand.id, profile.updatedAt),
    },
  })
}

export async function getProductProfileForCheck(
  actor: Pick<Actor, 'organizationId'>,
  input: z.infer<typeof getBrandInput>,
): Promise<Result<ProductProfileForCheck, BrandsReason>> {
  const found = await getBrandWithProfile(actor.organizationId, input.brandId)
  if (!found) return err('not_found')
  const facts = factsOf(found.profile)
  return ok({ facts, missing: missingFacts(facts), changedAt: found.profile.updatedAt })
}

// Commands

export const createBrandInput = z.object({ name: z.string().trim().min(1).max(BRAND_NAME_MAX_LENGTH) })
export async function createBrand(
  actor: Actor,
  input: z.infer<typeof createBrandInput>,
): Promise<Result<{ brandId: string }, BrandsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  if (await isBrandNameTaken(actor.organizationId, input.name)) return err('brand_name_taken')
  const brandId = await db.transaction(async (tx) => {
    const [brand] = await tx
      .insert(brands)
      .values({ organizationId: actor.organizationId, name: input.name })
      .returning({ id: brands.id })
    if (!brand) throw new Error('createBrand: insert returned no row')
    await tx.insert(productProfiles).values({ organizationId: actor.organizationId, brandId: brand.id })
    await tx.insert(auditLog).values(auditEntry(actor, 'brand.created', brand.id, { name: input.name }))
    return brand.id
  })
  return ok({ brandId })
}

export const renameBrandInput = z.object({
  brandId: z.string().min(1),
  name: z.string().trim().min(1).max(BRAND_NAME_MAX_LENGTH),
})
export async function renameBrand(
  actor: Actor,
  input: z.infer<typeof renameBrandInput>,
): Promise<Result<{ brandId: string }, BrandsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const found = await getBrandWithProfile(actor.organizationId, input.brandId)
  if (!found) return err('not_found')
  if (found.brand.name === input.name) return ok({ brandId: input.brandId })
  if (await isBrandNameTaken(actor.organizationId, input.name)) return err('brand_name_taken')
  await db.transaction(async (tx) => {
    await tx.update(brands).set({ name: input.name }).where(eq(brands.id, input.brandId))
    await tx
      .insert(auditLog)
      .values(auditEntry(actor, 'brand.renamed', input.brandId, { from: found.brand.name, to: input.name }))
  })
  return ok({ brandId: input.brandId })
}

/** Each fact: a value sets it, `null` clears it back to unknown, leaving it out keeps it. */
export const updateProductProfileInput = z.object({
  brandId: z.string().min(1),
  expectedVersion: z.number().int(),
  prescription: z.boolean().nullable().optional(),
  compounded: z.boolean().nullable().optional(),
  compoundingPharmacy: z.string().trim().nullable().optional(),
  activeIngredient: z.string().trim().nullable().optional(),
  relatedBrandNameDrug: z.string().trim().nullable().optional(),
  certificationStatus: z.enum(['none', 'pending', 'certified']).nullable().optional(),
  requiredDisclosures: z.array(z.string().trim().min(1)).nullable().optional(),
  safetyInformation: z.string().trim().nullable().optional(),
})
export async function updateProductProfile(
  actor: Actor,
  input: z.infer<typeof updateProductProfileInput>,
): Promise<Result<{ productProfileId: string; version: number }, BrandsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const found = await getBrandWithProfile(actor.organizationId, input.brandId)
  if (!found) return err('not_found')
  const { brandId, expectedVersion, ...changes } = input
  const next = { ...found.profile, ...emptyToNull(changes) }
  const version = expectedVersion + 1
  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(productProfiles)
      .set({ ...emptyToNull(changes), status: statusFor(factsOf(next)), version })
      .where(and(eq(productProfiles.id, found.profile.id), eq(productProfiles.version, expectedVersion)))
      .returning({ id: productProfiles.id })
    if (rows.length === 0) return false
    await tx
      .insert(auditLog)
      .values(auditEntry(actor, 'product_profile.updated', brandId, { version, changes }))
    return true
  })
  if (!updated) return err('stale_version')
  return ok({ productProfileId: found.profile.id, version })
}

/** Confirming a complete Product Profile triggers a re-check (#1 story 6); the Check slice listens for it. */
export const confirmProductProfileInput = z.object({
  brandId: z.string().min(1),
  expectedVersion: z.number().int(),
})
export async function confirmProductProfile(
  actor: Actor,
  input: z.infer<typeof confirmProductProfileInput>,
): Promise<Result<{ productProfileId: string }, BrandsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const found = await getBrandWithProfile(actor.organizationId, input.brandId)
  if (!found) return err('not_found')
  const { profile } = found
  if (profile.version !== input.expectedVersion) return err('stale_version')
  if (missingFacts(factsOf(profile)).length > 0) return err('profile_incomplete')
  const confirmed = await db.transaction(async (tx) => {
    // Confirming changes no fact, so it keeps `updatedAt`: existing Checks stay current.
    const rows = await tx
      .update(productProfiles)
      .set({ confirmedAt: new Date(), version: profile.version + 1, updatedAt: profile.updatedAt })
      .where(and(eq(productProfiles.id, profile.id), eq(productProfiles.version, input.expectedVersion)))
      .returning({ id: productProfiles.id })
    if (rows.length === 0) return false
    await tx.insert(auditLog).values(auditEntry(actor, 'product_profile.confirmed', input.brandId, {}))
    await tx
      .insert(habitEvents)
      .values({
        organizationId: actor.organizationId,
        userId: actor.userId,
        event: 'product_profile_confirmed',
      })
    return true
  })
  if (!confirmed) return err('stale_version')
  return ok({ productProfileId: profile.id })
}

// Internals

async function getBrandWithProfile(organizationId: string, brandId: string) {
  const [row] = await db
    .select({ brand: brands, profile: productProfiles })
    .from(brands)
    .innerJoin(productProfiles, eq(productProfiles.brandId, brands.id))
    .where(and(eq(brands.organizationId, organizationId), eq(brands.id, brandId)))
  return row
}

async function isBrandNameTaken(organizationId: string, name: string): Promise<boolean> {
  const rows = await db
    .select({ name: brands.name })
    .from(brands)
    .where(eq(brands.organizationId, organizationId))
  return rows.some((row) => row.name.toLowerCase() === name.toLowerCase())
}

/** Ads whose latest full Check finished before the Product Profile last changed. */
async function getProfileStaleness(brandId: string, changedAt: Date): Promise<ProfileStaleness> {
  const latest = await db
    .select({ adId: ads.id, checkedAt: max(checks.completedAt) })
    .from(ads)
    .innerJoin(adVersions, eq(adVersions.adId, ads.id))
    .innerJoin(checks, eq(checks.adVersionId, adVersions.id))
    .where(
      and(
        eq(ads.brandId, brandId),
        eq(checks.kind, 'full'),
        inArray(checks.state, ['completed', 'completed_with_gaps']),
      ),
    )
    .groupBy(ads.id)
  if (latest.length === 0) return { status: 'no_checks' }
  const staleAdCount = latest.filter((row) => row.checkedAt && row.checkedAt < changedAt).length
  return staleAdCount > 0 ? { status: 'stale', staleAdCount } : { status: 'current' }
}

/** A stored profile as facts: unknown facts are absent, never null. */
function factsOf(profile: Omit<ProfileRow, 'id'>): Partial<ProductProfileFacts> {
  const facts: Partial<ProductProfileFacts> = {}
  if (profile.prescription !== null) facts.prescription = profile.prescription
  if (profile.compounded !== null) facts.compounded = profile.compounded
  if (profile.compoundingPharmacy) facts.compoundingPharmacy = profile.compoundingPharmacy
  if (profile.activeIngredient) facts.activeIngredient = profile.activeIngredient
  if (profile.relatedBrandNameDrug) facts.relatedBrandNameDrug = profile.relatedBrandNameDrug
  if (profile.certificationStatus) facts.certificationStatus = profile.certificationStatus
  if (profile.requiredDisclosures?.length) facts.requiredDisclosures = profile.requiredDisclosures
  if (profile.safetyInformation) facts.safetyInformation = profile.safetyInformation
  return facts
}

/**
 * Unknown facts that apply to this product. A compounding pharmacy and a related brand-name drug only apply
 * to a compounded product; certification only to a prescription one.
 */
function missingFacts(facts: Partial<ProductProfileFacts>): ProductProfileFact[] {
  return PRODUCT_PROFILE_FACTS.filter((fact) => facts[fact] === undefined && appliesTo(fact, facts))
}

function appliesTo(fact: ProductProfileFact, facts: Partial<ProductProfileFacts>): boolean {
  switch (fact) {
    case 'compoundingPharmacy':
    case 'relatedBrandNameDrug':
      return facts.compounded !== false
    case 'certificationStatus':
      return facts.prescription !== false
    case 'prescription':
    case 'compounded':
    case 'activeIngredient':
    case 'requiredDisclosures':
    case 'safetyInformation':
      return true
  }
}

function statusFor(facts: Partial<ProductProfileFacts>): ProductProfileStatus {
  return missingFacts(facts).length === 0 ? 'complete' : 'incomplete'
}

type ProfileChanges = Omit<z.infer<typeof updateProductProfileInput>, 'brandId' | 'expectedVersion'>

/** Blank text and an empty disclosure list mean "unknown", stored as null. */
function emptyToNull(changes: ProfileChanges): ProfileChanges {
  return Object.fromEntries(
    Object.entries(changes)
      .filter(([, value]) => value !== undefined)
      .map(([fact, value]) => [fact, value === '' || isEmptyList(value) ? null : value]),
  ) as ProfileChanges
}

function isEmptyList(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0
}

function auditEntry(actor: Actor, action: string, brandId: string, details: Record<string, unknown>) {
  return {
    organizationId: actor.organizationId,
    actorKind: 'member' as const,
    actorId: actor.userId,
    action,
    subjectType: 'brand',
    subjectId: brandId,
    details,
  }
}
