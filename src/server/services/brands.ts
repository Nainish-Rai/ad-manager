import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Owned by #6: Brands and Product Profiles (#1 stories 9, 12). */

export type BrandsReason = CommonReason | 'brand_name_taken' | 'profile_incomplete'

export const createBrandInput = z.object({ name: z.string().trim().min(1) })
export async function createBrand(
  actor: Actor,
  input: z.infer<typeof createBrandInput>,
): Promise<Result<{ brandId: string }, BrandsReason>> {
  return notImplemented()
}

export const renameBrandInput = z.object({ brandId: z.string(), name: z.string().trim().min(1) })
export async function renameBrand(
  actor: Actor,
  input: z.infer<typeof renameBrandInput>,
): Promise<Result<{ brandId: string }, BrandsReason>> {
  return notImplemented()
}

export const updateProductProfileInput = z.object({
  brandId: z.string(),
  expectedVersion: z.number().int(),
  prescription: z.boolean().optional(),
  compounded: z.boolean().optional(),
  compoundingPharmacy: z.string().optional(),
  activeIngredient: z.string().optional(),
  relatedBrandNameDrug: z.string().optional(),
  certificationStatus: z.enum(['none', 'pending', 'certified']).optional(),
  requiredDisclosures: z.array(z.string()).optional(),
  safetyInformation: z.string().optional(),
})
export async function updateProductProfile(
  actor: Actor,
  input: z.infer<typeof updateProductProfileInput>,
): Promise<Result<{ productProfileId: string; version: number }, BrandsReason>> {
  return notImplemented()
}

/** Confirming a complete Product Profile triggers a re-check (#1 story 6). */
export const confirmProductProfileInput = z.object({ brandId: z.string(), expectedVersion: z.number().int() })
export async function confirmProductProfile(
  actor: Actor,
  input: z.infer<typeof confirmProductProfileInput>,
): Promise<Result<{ productProfileId: string }, BrandsReason>> {
  return notImplemented()
}
