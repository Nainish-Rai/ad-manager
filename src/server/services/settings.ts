import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import { ROLES, type Actor } from '../domain/roles'
import { AUTHORITIES } from '../db/schema'

/** Organization, members, Brands, Product Profiles and Rule Pack selection (#1 stories 9, 10, 12, 70). */

export type SettingsReason =
  CommonReason | 'member_already_exists' | 'last_admin' | 'brand_name_taken' | 'profile_incomplete'

export const inviteMemberInput = z.object({ email: z.email(), role: z.enum(ROLES) })
export async function inviteMember(
  actor: Actor,
  input: z.infer<typeof inviteMemberInput>,
): Promise<Result<{ invitationId: string }, SettingsReason>> {
  return notImplemented()
}

export const changeMemberRoleInput = z.object({ memberId: z.string(), role: z.enum(ROLES) })
export async function changeMemberRole(
  actor: Actor,
  input: z.infer<typeof changeMemberRoleInput>,
): Promise<Result<{ memberId: string }, SettingsReason>> {
  return notImplemented()
}

export const removeMemberInput = z.object({ memberId: z.string() })
export async function removeMember(
  actor: Actor,
  input: z.infer<typeof removeMemberInput>,
): Promise<Result<{ memberId: string }, SettingsReason>> {
  return notImplemented()
}

export const createBrandInput = z.object({ name: z.string().trim().min(1) })
export async function createBrand(
  actor: Actor,
  input: z.infer<typeof createBrandInput>,
): Promise<Result<{ brandId: string }, SettingsReason>> {
  return notImplemented()
}

export const renameBrandInput = z.object({ brandId: z.string(), name: z.string().trim().min(1) })
export async function renameBrand(
  actor: Actor,
  input: z.infer<typeof renameBrandInput>,
): Promise<Result<{ brandId: string }, SettingsReason>> {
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
): Promise<Result<{ productProfileId: string; version: number }, SettingsReason>> {
  return notImplemented()
}

/** Confirming a complete Product Profile triggers a re-check (#1 story 6). */
export const confirmProductProfileInput = z.object({ brandId: z.string(), expectedVersion: z.number().int() })
export async function confirmProductProfile(
  actor: Actor,
  input: z.infer<typeof confirmProductProfileInput>,
): Promise<Result<{ productProfileId: string }, SettingsReason>> {
  return notImplemented()
}

export const selectRulePacksInput = z.object({ authorities: z.array(z.enum(AUTHORITIES)).min(1) })
export async function selectRulePacks(
  actor: Actor,
  input: z.infer<typeof selectRulePacksInput>,
): Promise<Result<{ authorities: string[] }, SettingsReason>> {
  return notImplemented()
}

export const exportOrganizationDataInput = z.object({ idempotencyKey: z.string() })
export async function exportOrganizationData(
  actor: Actor,
  input: z.infer<typeof exportOrganizationDataInput>,
): Promise<Result<{ exportId: string }, SettingsReason>> {
  return notImplemented()
}
