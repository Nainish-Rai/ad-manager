import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import { db } from '../db/client'
import {
  adVersions,
  ads,
  recheckItems,
  recheckRuns,
  regulatoryUpdates,
  ruleChanges,
  rulePacks,
  workflowSteps,
} from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Operator, SystemActor } from '../domain/roles'
import { ensureSeedRulePacks } from '../rules'
import { draftRuleChangesFromUpdate } from '../rules/drafting'
import { parseProposal } from '../rules/proposals'
import { findNewFindings, flagForReReview, runFullCheck, startSystemRecheck } from './ads'
import {
  ALL_RULES,
  applyProposal,
  auditRulePackEvent,
  ensurePolicyFlags,
  getCurrentPack,
  getOrganizationsUsing,
  getPackContents,
  writeNextVersion,
  type PackReason,
} from './rules-packs'
import { RECHECK_STALL_MS } from './rules-queries'

/**
 * Owned by #18: the rule-change queue, Policy Flags and re-check of Approved Ads. Rules are global, so these
 * take an Operator (our concierge team, see requireOperator), never an Organization's Admin.
 */

export type RulesReason =
  | CommonReason
  | PackReason
  | AiReason
  | 'rule_change_already_decided'
  | 'draft_in_progress'
  | 'no_text'
  | 'recheck_not_resumable'

export { POLICY_FLAGS } from './rules-packs'
export { getRuleChangeAdmin, RECHECK_STALL_MS, type RuleChangeAdmin } from './rules-queries'

/** What a Rule Pack bump returns: the new version and the re-check run the caller enqueues. */
export type PackBump = { rulePackId: string; version: number; recheckRunId: string }

export const draftRuleChangesInput = z.object({ regulatoryUpdateId: z.string() })
/** "Draft changes" on one Regulatory Update: AI drafts replace the update's earlier pending drafts. */
export async function draftRuleChanges(
  operator: Operator,
  input: z.infer<typeof draftRuleChangesInput>,
): Promise<Result<{ drafted: number }, RulesReason>> {
  const parsed = draftRuleChangesInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  return draftRuleChangesFromUpdate(parsed.data.regulatoryUpdateId, operator.userId)
}

export const approveRuleChangeInput = z.object({ ruleChangeId: z.string(), idempotencyKey: z.string() })
/** Bumps the Rule Pack version; the caller then enqueues the re-check of Approved Ads (`recheckRunId`). */
export async function approveRuleChange(
  operator: Operator,
  input: z.infer<typeof approveRuleChangeInput>,
): Promise<Result<PackBump, RulesReason>> {
  const parsed = approveRuleChangeInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const stepKey = `approve-rule-change:${parsed.data.idempotencyKey}`
  const replay = await getStepResult<PackBump>(stepKey)
  if (replay) return ok(replay)
  await ensureSeedRulePacks()
  const [change] = await db
    .select({ change: ruleChanges, authority: rulePacks.authority })
    .from(ruleChanges)
    .innerJoin(rulePacks, eq(rulePacks.id, ruleChanges.rulePackId))
    .where(eq(ruleChanges.id, parsed.data.ruleChangeId))
  if (!change) return err('not_found')
  if (change.change.state !== 'pending') return err('rule_change_already_decided')
  const proposal = parseProposal(change.change.kind, change.change.proposal)
  if (!proposal) return err('rule_change_invalid')
  return db.transaction(async (tx) => {
    const current = await getCurrentPack(tx, change.authority)
    const edit = applyProposal(
      await getPackContents(tx, current.id),
      proposal,
      change.authority,
      operator.userId,
    )
    if (!edit.ok) return edit
    const decided = await tx
      .update(ruleChanges)
      .set({ state: 'approved', decidedById: operator.userId, decidedAt: new Date() })
      .where(and(eq(ruleChanges.id, change.change.id), eq(ruleChanges.state, 'pending')))
      .returning({ id: ruleChanges.id })
    if (decided.length === 0) return err('rule_change_already_decided')
    const bump = await writeNextVersion(tx, current, edit.value, {
      trigger: 'rule_change',
      ruleChangeId: change.change.id,
    })
    if (change.change.regulatoryUpdateId) {
      await tx
        .update(regulatoryUpdates)
        .set({ state: 'approved' })
        .where(eq(regulatoryUpdates.id, change.change.regulatoryUpdateId))
    }
    await auditRulePackEvent(tx, change.authority, operator, 'rule_change_approved', bump.pack.id, {
      ruleChangeId: change.change.id,
      regulatoryUpdateId: change.change.regulatoryUpdateId,
      action: proposal.action,
      fromVersion: current.version,
      toVersion: bump.pack.version,
    })
    const result: PackBump = {
      rulePackId: bump.pack.id,
      version: bump.pack.version,
      recheckRunId: bump.recheckRunId,
    }
    await tx.insert(workflowSteps).values({ idempotencyKey: stepKey, step: 'approve_rule_change', result })
    return ok(result)
  })
}

export const rejectRuleChangeInput = z.object({ ruleChangeId: z.string(), reason: z.string().trim().min(1) })
/** Rejects a drafted change with a reason. The Rule Pack version does not change. */
export async function rejectRuleChange(
  operator: Operator,
  input: z.infer<typeof rejectRuleChangeInput>,
): Promise<Result<{ ruleChangeId: string }, RulesReason>> {
  const parsed = rejectRuleChangeInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const [change] = await db
    .select({ change: ruleChanges, authority: rulePacks.authority })
    .from(ruleChanges)
    .innerJoin(rulePacks, eq(rulePacks.id, ruleChanges.rulePackId))
    .where(eq(ruleChanges.id, parsed.data.ruleChangeId))
  if (!change) return err('not_found')
  return db.transaction(async (tx) => {
    const decided = await tx
      .update(ruleChanges)
      .set({
        state: 'rejected',
        decidedById: operator.userId,
        decidedAt: new Date(),
        decisionReason: parsed.data.reason,
      })
      .where(and(eq(ruleChanges.id, change.change.id), eq(ruleChanges.state, 'pending')))
      .returning({ id: ruleChanges.id })
    if (decided.length === 0) return err('rule_change_already_decided')
    if (change.change.regulatoryUpdateId) await settleUpdateAfterReject(tx, change.change.regulatoryUpdateId)
    await auditRulePackEvent(
      tx,
      change.authority,
      operator,
      'rule_change_rejected',
      change.change.rulePackId,
      {
        ruleChangeId: change.change.id,
        reason: parsed.data.reason,
      },
    )
    return ok({ ruleChangeId: change.change.id })
  })
}

export const setPolicyFlagInput = z.object({ rulePackId: z.string(), key: z.string(), enabled: z.boolean() })
/**
 * Flips a Policy Flag. `rulePackId` is the version the operator saw; an older one is `stale_version`, as is
 * a flag already in the asked-for position. The flip bumps the pack and every Rule is re-checked.
 */
export async function setPolicyFlag(
  operator: Operator,
  input: z.infer<typeof setPolicyFlagInput>,
): Promise<Result<PackBump, RulesReason>> {
  const parsed = setPolicyFlagInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  await ensurePolicyFlags()
  const [seen] = await db.select().from(rulePacks).where(eq(rulePacks.id, parsed.data.rulePackId))
  if (!seen) return err('not_found')
  return db.transaction(async (tx) => {
    const current = await getCurrentPack(tx, seen.authority)
    if (current.id !== seen.id) return err('stale_version')
    const contents = await getPackContents(tx, current.id)
    const flag = contents.flags.find((existing) => existing.key === parsed.data.key)
    if (!flag) return err('policy_flag_unknown')
    if (flag.enabled === parsed.data.enabled) return err('stale_version')
    const proposal = {
      action: 'set_policy_flag' as const,
      key: parsed.data.key,
      enabled: parsed.data.enabled,
    }
    const edit = applyProposal(contents, proposal, current.authority, operator.userId)
    if (!edit.ok) return edit
    const bump = await writeNextVersion(tx, current, edit.value, { trigger: 'policy_flag' })
    await auditRulePackEvent(tx, current.authority, operator, 'policy_flag_changed', bump.pack.id, {
      key: parsed.data.key,
      enabled: parsed.data.enabled,
      fromVersion: current.version,
      toVersion: bump.pack.version,
    })
    return ok({ rulePackId: bump.pack.id, version: bump.pack.version, recheckRunId: bump.recheckRunId })
  })
}

export const resumeRecheckInput = z.object({ recheckRunId: z.string() })
/** Restarts an interrupted re-check run (server restart). Ads already re-checked are not checked again. */
export async function resumeRecheck(
  operator: Operator,
  input: z.infer<typeof resumeRecheckInput>,
): Promise<Result<{ recheckRunId: string }, RulesReason>> {
  const parsed = resumeRecheckInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const [run] = await db.select().from(recheckRuns).where(eq(recheckRuns.id, parsed.data.recheckRunId))
  if (!run) return err('not_found')
  const interrupted = run.state === 'running' && Date.now() - run.startedAt.getTime() > RECHECK_STALL_MS
  if (!interrupted && run.state !== 'failed') return err('recheck_not_resumable')
  await db
    .update(recheckRuns)
    .set({ state: 'running', startedAt: new Date(), finishedAt: null })
    .where(eq(recheckRuns.id, run.id))
  return ok({ recheckRunId: run.id })
}

export const recheckApprovedAdsInput = z.object({ recheckRunId: z.string() })
/**
 * Re-checks every Approved Ad of every Organization using the bumped pack. Ads with new Findings move to
 * Needs re-review first; then each gets its system re-check, which routes it through the normal Verdict.
 * Idempotent per Ad Version and pack version, so an interrupted run resumes where it stopped.
 */
export async function recheckApprovedAds(
  actor: SystemActor,
  input: z.infer<typeof recheckApprovedAdsInput>,
): Promise<Result<{ flaggedAdIds: string[] }, RulesReason>> {
  const [found] = await db
    .select({ run: recheckRuns, authority: rulePacks.authority })
    .from(recheckRuns)
    .innerJoin(rulePacks, eq(rulePacks.id, recheckRuns.rulePackId))
    .where(eq(recheckRuns.id, input.recheckRunId))
  if (!found) return err('not_found')
  const { run } = found
  try {
    if (run.changedRuleCodes.length > 0) {
      const organizationIds = await getOrganizationsUsing(db, found.authority)
      await flagAdsWithNewFindings(run, organizationIds)
      await recheckFlaggedAds(run)
    }
    const items = await db.select().from(recheckItems).where(eq(recheckItems.runId, run.id))
    const failed = items.some((item) => item.outcome === 'failed')
    await db
      .update(recheckRuns)
      .set({ state: failed ? 'completed_with_failures' : 'completed', finishedAt: new Date() })
      .where(eq(recheckRuns.id, run.id))
    return ok({ flaggedAdIds: items.filter((item) => item.outcome === 'flagged').map((item) => item.adId) })
  } catch (error) {
    await db
      .update(recheckRuns)
      .set({ state: 'failed', finishedAt: new Date() })
      .where(eq(recheckRuns.id, run.id))
    throw new Error(`Re-check run ${run.id} failed`, { cause: error })
  }

  async function flagAdsWithNewFindings(
    run: typeof recheckRuns.$inferSelect,
    organizationIds: string[],
  ): Promise<void> {
    if (organizationIds.length === 0) return
    const approved = await db
      .select({ adId: ads.id, adVersionId: adVersions.id })
      .from(ads)
      .innerJoin(
        adVersions,
        and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
      )
      .where(and(eq(ads.state, 'approved'), inArray(ads.organizationId, organizationIds)))
    const ruleCodes = run.changedRuleCodes.includes(ALL_RULES) ? [] : run.changedRuleCodes
    for (const ad of approved) {
      await db
        .insert(recheckItems)
        .values({ runId: run.id, rulePackId: run.rulePackId, ...ad })
        .onConflictDoNothing()
      const [item] = await db
        .select()
        .from(recheckItems)
        .where(and(eq(recheckItems.adVersionId, ad.adVersionId), eq(recheckItems.rulePackId, run.rulePackId)))
      if (!item || item.outcome !== 'pending') continue
      await settleItem(item.id, await probeAd(run, ad, ruleCodes))
    }
  }

  async function probeAd(
    run: typeof recheckRuns.$inferSelect,
    ad: { adId: string; adVersionId: string },
    ruleCodes: string[],
  ): Promise<{
    outcome: 'unchanged' | 'flagged' | 'failed' | 'skipped'
    newFindings?: { ruleCode: string; text: string }[]
  }> {
    const probe = await findNewFindings(actor, { adVersionId: ad.adVersionId, ruleCodes })
    if (!probe.ok) return { outcome: 'failed' }
    if (probe.value.newFindings.length === 0) return { outcome: 'unchanged' }
    const flagged = await flagForReReview(actor, {
      adId: ad.adId,
      expectedAdVersionId: ad.adVersionId,
      newFindings: probe.value.newFindings,
      details: { recheckRunId: run.id, rulePackId: run.rulePackId, ruleChangeId: run.ruleChangeId },
    })
    // The Ad was edited or moved since it was listed: it is no longer the Approved Ad Version we checked.
    if (!flagged.ok) return { outcome: 'skipped' }
    return { outcome: 'flagged', newFindings: probe.value.newFindings }
  }

  async function recheckFlaggedAds(run: typeof recheckRuns.$inferSelect): Promise<void> {
    const flagged = await db
      .select()
      .from(recheckItems)
      .where(and(eq(recheckItems.runId, run.id), eq(recheckItems.outcome, 'flagged')))
    for (const item of flagged) {
      const started = await startSystemRecheck(actor, {
        adId: item.adId,
        expectedAdVersionId: item.adVersionId,
        idempotencyKey: `${run.rulePackId}:${item.adVersionId}`,
      })
      // Already re-checked, or edited by its author since: nothing left for this run to do.
      if (!started.ok) continue
      await runFullCheck(actor, {
        adVersionId: started.value.check.adVersionId,
        idempotencyKey: started.value.check.idempotencyKey,
      })
    }
  }
}

async function settleItem(
  itemId: string,
  result: {
    outcome: 'unchanged' | 'flagged' | 'failed' | 'skipped'
    newFindings?: { ruleCode: string; text: string }[]
  },
): Promise<void> {
  await db
    .update(recheckItems)
    .set({ outcome: result.outcome, newFindings: result.newFindings ?? [] })
    .where(eq(recheckItems.id, itemId))
}

/** An update whose drafts were all rejected reads "rejected" on the Radar; one with any approved stays approved. */
async function settleUpdateAfterReject(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  regulatoryUpdateId: string,
): Promise<void> {
  const siblings = await tx
    .select({ state: ruleChanges.state })
    .from(ruleChanges)
    .where(eq(ruleChanges.regulatoryUpdateId, regulatoryUpdateId))
  if (siblings.every((sibling) => sibling.state === 'rejected')) {
    await tx
      .update(regulatoryUpdates)
      .set({ state: 'rejected' })
      .where(eq(regulatoryUpdates.id, regulatoryUpdateId))
  }
}

async function getStepResult<T>(idempotencyKey: string): Promise<T | undefined> {
  const [row] = await db
    .select({ result: workflowSteps.result })
    .from(workflowSteps)
    .where(eq(workflowSteps.idempotencyKey, idempotencyKey))
  return row ? (row.result as T) : undefined
}
