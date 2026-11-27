import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'

/** Our team's rule-change queue and Policy Flags (#1 stories 61-64). */

export type AdminReason = CommonReason | 'rule_change_already_decided' | 'policy_flag_unknown'

export const approveRuleChangeInput = z.object({ ruleChangeId: z.string(), idempotencyKey: z.string() })
/** Bumps the Rule Pack version, then re-checks Approved Ads. */
export async function approveRuleChange(
  actor: Actor,
  input: z.infer<typeof approveRuleChangeInput>,
): Promise<Result<{ rulePackId: string; version: number }, AdminReason>> {
  return notImplemented()
}

export const rejectRuleChangeInput = z.object({ ruleChangeId: z.string(), reason: z.string().trim().min(1) })
export async function rejectRuleChange(
  actor: Actor,
  input: z.infer<typeof rejectRuleChangeInput>,
): Promise<Result<{ ruleChangeId: string }, AdminReason>> {
  return notImplemented()
}

export const setPolicyFlagInput = z.object({ rulePackId: z.string(), key: z.string(), enabled: z.boolean() })
export async function setPolicyFlag(
  actor: Actor,
  input: z.infer<typeof setPolicyFlagInput>,
): Promise<Result<{ policyFlagId: string }, AdminReason>> {
  return notImplemented()
}

export const recheckApprovedAdsInput = z.object({ rulePackId: z.string(), idempotencyKey: z.string() })
/** Flags Approved Ads that now produce Findings as Needs re-review. */
export async function recheckApprovedAds(
  actor: SystemActor,
  input: z.infer<typeof recheckApprovedAdsInput>,
): Promise<Result<{ flaggedAdIds: string[] }, AdminReason>> {
  return notImplemented()
}
