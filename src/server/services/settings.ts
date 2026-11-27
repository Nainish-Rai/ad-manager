import { z } from 'zod'

import { AUTHORITIES } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import { ROLES, type Actor } from '../domain/roles'

/** Members, roles and Rule Pack selection for one Organization (#1 story 10). */

export type SettingsReason = CommonReason | 'member_already_exists' | 'already_in_organization' | 'last_admin'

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

export const selectRulePacksInput = z.object({ authorities: z.array(z.enum(AUTHORITIES)).min(1) })
export async function selectRulePacks(
  actor: Actor,
  input: z.infer<typeof selectRulePacksInput>,
): Promise<Result<{ authorities: string[] }, SettingsReason>> {
  return notImplemented()
}
