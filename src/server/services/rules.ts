import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Operator, SystemActor } from '../domain/roles'

/**
 * Owned by #18: the rule-change queue, Policy Flags and re-check of Approved Ads. Rules are global, so these
 * take an Operator (our concierge team, see requireOperator), never an Organization's Admin.
 */

export type RulesReason = CommonReason | 'rule_change_already_decided' | 'policy_flag_unknown'

export const approveRuleChangeInput = z.object({ ruleChangeId: z.string(), idempotencyKey: z.string() })
/** Bumps the Rule Pack version, then re-checks Approved Ads. */
export async function approveRuleChange(
  operator: Operator,
  input: z.infer<typeof approveRuleChangeInput>,
): Promise<Result<{ rulePackId: string; version: number }, RulesReason>> {
  return notImplemented()
}

export const rejectRuleChangeInput = z.object({ ruleChangeId: z.string(), reason: z.string().trim().min(1) })
export async function rejectRuleChange(
  operator: Operator,
  input: z.infer<typeof rejectRuleChangeInput>,
): Promise<Result<{ ruleChangeId: string }, RulesReason>> {
  return notImplemented()
}

export const setPolicyFlagInput = z.object({ rulePackId: z.string(), key: z.string(), enabled: z.boolean() })
export async function setPolicyFlag(
  operator: Operator,
  input: z.infer<typeof setPolicyFlagInput>,
): Promise<Result<{ policyFlagId: string }, RulesReason>> {
  return notImplemented()
}

export const recheckApprovedAdsInput = z.object({ rulePackId: z.string(), idempotencyKey: z.string() })
/** Flags Approved Ads that now produce Findings as Needs re-review. */
export async function recheckApprovedAds(
  actor: SystemActor,
  input: z.infer<typeof recheckApprovedAdsInput>,
): Promise<Result<{ flaggedAdIds: string[] }, RulesReason>> {
  return notImplemented()
}
