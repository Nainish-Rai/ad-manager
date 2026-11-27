import { and, desc, eq, inArray } from 'drizzle-orm'

import type { Authority } from '../compliance'
import { db } from '../db/client'
import {
  auditLog,
  organization,
  organizationRulePacks,
  policyFlags,
  precedents,
  recheckRuns,
  rulePacks,
  rules,
  type RECHECK_TRIGGERS,
} from '../db/schema'
import { err, ok, type Result } from '../domain/result'
import type { Operator } from '../domain/roles'
import { ensureSeedRulePacks } from '../rules'
import { wordingRuleData, type RuleChangeProposal } from '../rules/proposals'

/**
 * Rule Pack versioning for the rules service (#18). A change never edits a pack: it copies the newest
 * version with the change applied as the next version, carries Policy Flags and Precedent links over, and
 * deactivates the old version, which stays for the provenance of every Check that used it.
 */

export type PackReason = 'rule_not_found' | 'rule_code_taken' | 'rule_change_invalid' | 'policy_flag_unknown'

/** `changedRuleCodes` value meaning every Rule may produce new Findings (a Policy Flag change). */
export const ALL_RULES = '*'

/** Policy Flags our team can flip, per authority. A flag starts off; flipping it bumps the pack. */
export const POLICY_FLAGS = [
  {
    authority: 'fda',
    key: 'adequate_provision_allowed',
    description:
      'Broadcast ads may meet the major-statement requirement through adequate provision instead of a full brief summary (pending FDA rule, RIN 0910-AJ14).',
  },
] as const satisfies readonly { authority: Authority; key: string; description: string }[]

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type RulePackRow = typeof rulePacks.$inferSelect
type RuleRow = typeof rules.$inferSelect
type RuleDraft = Omit<RuleRow, 'id' | 'rulePackId' | 'createdAt'> & { fromRuleId?: string }
type FlagDraft = { key: string; enabled: boolean; description: string; updatedById: string | null }
type PrecedentLink = Extract<RuleChangeProposal, { action: 'link_precedent' }>

/** A pack's contents with one change applied, plus which Rules can now produce new Findings. */
export type PackEdit = {
  rules: RuleDraft[]
  flags: FlagDraft[]
  links: PrecedentLink[]
  changedRuleCodes: string[]
}

export type PackContents = { rules: RuleDraft[]; flags: FlagDraft[] }

/** The newest active version of an authority's pack, the one Checks use. Call `ensureSeedRulePacks` first. */
export async function getCurrentPack(executor: Tx | typeof db, authority: Authority): Promise<RulePackRow> {
  const [row] = await executor
    .select()
    .from(rulePacks)
    .where(and(eq(rulePacks.authority, authority), eq(rulePacks.active, true)))
    .orderBy(desc(rulePacks.version))
    .limit(1)
  if (!row) throw new Error(`No active Rule Pack for ${authority}`)
  return row
}

export async function getPackContents(executor: Tx | typeof db, packId: string): Promise<PackContents> {
  const [ruleRows, flagRows] = await Promise.all([
    executor.select().from(rules).where(eq(rules.rulePackId, packId)),
    executor.select().from(policyFlags).where(eq(policyFlags.rulePackId, packId)),
  ])
  return {
    rules: ruleRows.map(({ id, rulePackId: _pack, createdAt: _created, ...rule }) => ({
      ...rule,
      fromRuleId: id,
    })),
    flags: flagRows.map((flag) => ({
      key: flag.key,
      enabled: flag.enabled,
      description: flag.description,
      updatedById: flag.updatedById,
    })),
  }
}

/** Applies a proposal to a pack's contents. Pure, so the diff on the queue and the approval agree. */
export function applyProposal(
  contents: PackContents,
  proposal: RuleChangeProposal,
  authority: Authority,
  updatedById: string | null,
): Result<PackEdit, PackReason> {
  const base = { rules: contents.rules, flags: contents.flags, links: [] as PrecedentLink[] }
  switch (proposal.action) {
    case 'add_rule': {
      if (contents.rules.some((rule) => rule.code === proposal.code)) return err('rule_code_taken')
      const rule: RuleDraft = {
        code: proposal.code,
        layer: proposal.layer,
        title: proposal.title,
        sourceText: proposal.sourceText,
        sourceUrl: proposal.sourceUrl,
        effectiveDate: proposal.effectiveDate,
        defaultSeverity: proposal.defaultSeverity,
        data: wordingRuleData(proposal),
      }
      return ok({ ...base, rules: [...contents.rules, rule], changedRuleCodes: [proposal.code] })
    }
    case 'change_wording': {
      const current = contents.rules.find((rule) => rule.code === proposal.ruleCode)
      if (!current) return err('rule_not_found')
      const data = changedData(current.data, proposal)
      if (!data) return err('rule_change_invalid')
      const changed: RuleDraft = {
        ...current,
        title: proposal.title ?? current.title,
        sourceText: proposal.sourceText ?? current.sourceText,
        data,
      }
      return ok({
        ...base,
        rules: contents.rules.map((rule) => (rule.code === proposal.ruleCode ? changed : rule)),
        changedRuleCodes: [proposal.ruleCode],
      })
    }
    case 'link_precedent':
      if (!contents.rules.some((rule) => rule.code === proposal.ruleCode)) return err('rule_not_found')
      // A Precedent is evidence shown on Findings; it never changes what a Check finds.
      return ok({ ...base, links: [proposal], changedRuleCodes: [] })
    case 'retire_rule':
      if (!contents.rules.some((rule) => rule.code === proposal.ruleCode)) return err('rule_not_found')
      return ok({
        ...base,
        rules: contents.rules.filter((rule) => rule.code !== proposal.ruleCode),
        changedRuleCodes: [],
      })
    case 'set_policy_flag': {
      const known = POLICY_FLAGS.find((flag) => flag.authority === authority && flag.key === proposal.key)
      if (!known) return err('policy_flag_unknown')
      const flag: FlagDraft = {
        key: known.key,
        enabled: proposal.enabled,
        description: known.description,
        updatedById,
      }
      return ok({
        ...base,
        flags: [...contents.flags.filter((existing) => existing.key !== known.key), flag],
        changedRuleCodes: [ALL_RULES],
      })
    }
  }
}

/** New lexicon and guidance for a wording Rule; `undefined` when the Rule is not one (patterns cannot apply). */
function changedData(
  data: Record<string, unknown>,
  proposal: Extract<RuleChangeProposal, { action: 'change_wording' }>,
): Record<string, unknown> | undefined {
  const touchesWording =
    proposal.addPatterns.length > 0 || proposal.removePatterns.length > 0 || proposal.judgeGuidance
  if (data.check !== 'wording') return touchesWording ? undefined : data
  const lexicon = Array.isArray(data.lexicon)
    ? (data.lexicon as { pattern: string; confidence: number }[])
    : []
  const removed = new Set(proposal.removePatterns)
  const kept = lexicon.filter((entry) => !removed.has(entry.pattern))
  const known = new Set(kept.map((entry) => entry.pattern))
  return {
    ...data,
    lexicon: [...kept, ...proposal.addPatterns.filter((entry) => !known.has(entry.pattern))],
    judgeGuidance: proposal.judgeGuidance ?? data.judgeGuidance,
  }
}

/** Writes `edit` as the next version of `current` and queues its re-check run. Returns the new pack. */
export async function writeNextVersion(
  tx: Tx,
  current: RulePackRow,
  edit: PackEdit,
  recheck: { trigger: (typeof RECHECK_TRIGGERS)[number]; ruleChangeId?: string },
): Promise<{ pack: RulePackRow; recheckRunId: string }> {
  const [pack] = await tx
    .insert(rulePacks)
    .values({ authority: current.authority, name: current.name, version: current.version + 1, active: true })
    .returning()
  if (!pack) throw new Error('Insert returned no Rule Pack')
  const inserted = edit.rules.length
    ? await tx
        .insert(rules)
        .values(edit.rules.map(({ fromRuleId: _from, ...rule }) => ({ ...rule, rulePackId: pack.id })))
        .returning({ id: rules.id, code: rules.code })
    : []
  const newIdOf = new Map(inserted.map((row) => [row.code, row.id]))
  if (edit.flags.length) {
    await tx.insert(policyFlags).values(edit.flags.map((flag) => ({ ...flag, rulePackId: pack.id })))
  }
  await carryPrecedents(tx, edit.rules, newIdOf)
  for (const link of edit.links) {
    const ruleId = newIdOf.get(link.ruleCode)
    if (ruleId) await tx.insert(precedents).values({ ...link.precedent, ruleId })
  }
  await tx.update(rulePacks).set({ active: false }).where(eq(rulePacks.id, current.id))
  const [run] = await tx
    .insert(recheckRuns)
    .values({
      rulePackId: pack.id,
      trigger: recheck.trigger,
      ruleChangeId: recheck.ruleChangeId,
      changedRuleCodes: edit.changedRuleCodes,
    })
    .returning({ id: recheckRuns.id })
  if (!run) throw new Error('Insert returned no re-check run')
  return { pack, recheckRunId: run.id }
}

/** Precedents stay linked: each carried-over Rule gets a copy of its predecessor's Precedent rows. */
async function carryPrecedents(tx: Tx, carried: RuleDraft[], newIdOf: Map<string, string>): Promise<void> {
  const fromIds = carried.flatMap((rule) => (rule.fromRuleId ? [rule.fromRuleId] : []))
  if (fromIds.length === 0) return
  const codeOf = new Map(carried.map((rule) => [rule.fromRuleId, rule.code]))
  const rows = await tx.select().from(precedents).where(inArray(precedents.ruleId, fromIds))
  const copies = rows.flatMap(({ id: _id, createdAt: _created, ruleId, ...precedent }) => {
    const newRuleId = newIdOf.get(codeOf.get(ruleId ?? '') ?? '')
    return newRuleId ? [{ ...precedent, ruleId: newRuleId }] : []
  })
  if (copies.length) await tx.insert(precedents).values(copies)
}

/** Organizations whose Checks use this authority: those that selected it, and those with no selection yet. */
export async function getOrganizationsUsing(
  executor: Tx | typeof db,
  authority: Authority,
): Promise<string[]> {
  const [all, selections] = await Promise.all([
    executor.select({ id: organization.id }).from(organization),
    executor
      .select({
        organizationId: organizationRulePacks.organizationId,
        authority: organizationRulePacks.authority,
      })
      .from(organizationRulePacks),
  ])
  return all
    .map((row) => row.id)
    .filter((id) => {
      const selected = selections.filter((row) => row.organizationId === id)
      return selected.length === 0 || selected.some((row) => row.authority === authority)
    })
}

/**
 * Audits a Rule Pack event in every Organization that uses the pack. Rule Packs are global and our operator is
 * not a member, so the entry is a system entry naming the operator in its details.
 */
export async function auditRulePackEvent(
  tx: Tx,
  authority: Authority,
  operator: Operator,
  action: string,
  subjectId: string,
  details: Record<string, unknown>,
): Promise<void> {
  const organizationIds = await getOrganizationsUsing(tx, authority)
  if (organizationIds.length === 0) return
  await tx.insert(auditLog).values(
    organizationIds.map((organizationId) => ({
      organizationId,
      actorKind: 'system' as const,
      action,
      subjectType: 'rule_pack',
      subjectId,
      details: { ...details, operator: { userId: operator.userId, name: operator.name } },
    })),
  )
}

/** Makes sure the current pack of each authority has a row for every Policy Flag it offers (off by default). */
export async function ensurePolicyFlags(): Promise<void> {
  await ensureSeedRulePacks()
  for (const flag of POLICY_FLAGS) {
    const pack = await getCurrentPack(db, flag.authority)
    await db
      .insert(policyFlags)
      .values({ rulePackId: pack.id, key: flag.key, description: flag.description, enabled: false })
      .onConflictDoNothing()
  }
}
