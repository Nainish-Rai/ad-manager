import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm'

import type { Authority } from '../compliance'
import { db } from '../db/client'
import {
  adVersions,
  ads,
  organization,
  recheckItems,
  recheckRuns,
  regulatoryUpdates,
  ruleChangeDrafts,
  ruleChanges,
  rulePacks,
  user,
  type RECHECK_TRIGGERS,
  type REGULATORY_SOURCES,
} from '../db/schema'
import type { AdState } from '../domain/states'
import type { Operator } from '../domain/roles'
import type { DraftFailure } from '../rules/drafting'
import { parseProposal, type RuleChangeProposal } from '../rules/proposals'
import { adTitle } from './ads-fields'
import {
  ALL_RULES,
  applyProposal,
  ensurePolicyFlags,
  getCurrentPack,
  getPackContents,
  type PackContents,
  type PackReason,
  type RulePackRow,
} from './rules-packs'

/** The operator's /admin screen (#18): queue, Policy Flags, Rule Pack versions, re-check runs, drafting. */

/** A re-check still "running" after this long died with its server; the operator can resume it. */
export const RECHECK_STALL_MS = 30 * 60_000
const DECIDED_SHOWN = 8
const RUNS_SHOWN = 5
const UPDATES_SHOWN = 12

export type DiffChange =
  | { status: 'added'; after: string }
  | { status: 'removed'; before: string }
  | { status: 'changed'; before: string; after: string }
export type DiffLine = { field: string; change: DiffChange }

export type ProposalView =
  | {
      status: 'valid'
      action: RuleChangeProposal['action']
      ruleCode: string
      title: string
      rationale: { status: 'none' } | { status: 'given'; text: string }
      diff: DiffLine[]
      applies: { status: 'ok' } | { status: 'blocked'; reason: PackReason }
    }
  | { status: 'invalid' }

export type RegulatorySource = (typeof REGULATORY_SOURCES)[number]
export type UpdateRef = { id: string; title: string; url: string; source: RegulatorySource }

export type QueueItemView = {
  id: string
  createdAt: Date
  update: { status: 'linked'; update: UpdateRef } | { status: 'none' }
  authority: Authority
  pack:
    | { status: 'current'; version: number }
    | { status: 'stale'; draftedVersion: number; currentVersion: number }
  proposal: ProposalView
}

export type DecidedView = {
  id: string
  state: 'approved' | 'rejected'
  authority: Authority
  title: string
  decidedAt: Date
  decidedBy: string
  reason: { status: 'none' } | { status: 'given'; text: string }
}

export type PackView = {
  id: string
  authority: Authority
  name: string
  version: number
  ruleCount: number
  flags: { key: string; enabled: boolean; description: string }[]
}

export type RecheckRunState = 'running' | 'interrupted' | 'completed' | 'completed_with_failures' | 'failed'

export type FlaggedAdView = {
  adId: string
  organizationName: string
  label: string
  currentState: AdState
  newFindings: { ruleCode: string; text: string }[]
}

export type RecheckRunView = {
  id: string
  authority: Authority
  version: number
  trigger: (typeof RECHECK_TRIGGERS)[number]
  state: RecheckRunState
  startedAt: Date
  scope: { status: 'no_finding_changes' } | { status: 'rules'; codes: string[] } | { status: 'all_rules' }
  counts: { checked: number; flagged: number; unchanged: number; failed: number; skipped: number }
  flaggedAds: FlaggedAdView[]
}

export type DraftStatus =
  | { status: 'not_drafted' }
  | { status: 'drafting' }
  | { status: 'drafted'; count: number }
  | { status: 'no_changes' }
  | { status: 'failed'; reason: DraftFailure }

export type DraftableUpdateView = UpdateRef & { publishedAt: Date; draft: DraftStatus }

export type RuleChangeAdmin = {
  queue: QueueItemView[]
  decided: DecidedView[]
  packs: PackView[]
  recheckRuns: RecheckRunView[]
  updates: DraftableUpdateView[]
}

export async function getRuleChangeAdmin(operator: Operator): Promise<RuleChangeAdmin> {
  await ensurePolicyFlags()
  const packs = await getCurrentPacks()
  const [queue, decided, recheckRunViews, updates] = await Promise.all([
    getQueue(packs),
    getDecided(packs),
    getRecheckRuns(),
    getDraftableUpdates(),
  ])
  return {
    queue,
    decided,
    packs: [...packs.values()].map(({ pack, contents }) => ({
      id: pack.id,
      authority: pack.authority,
      name: pack.name,
      version: pack.version,
      ruleCount: contents.rules.length,
      flags: contents.flags.map(({ key, enabled, description }) => ({ key, enabled, description })),
    })),
    recheckRuns: recheckRunViews,
    updates,
  }
}

type CurrentPacks = Map<Authority, { pack: RulePackRow; contents: PackContents }>

async function getCurrentPacks(): Promise<CurrentPacks> {
  const authorities = await db.selectDistinct({ authority: rulePacks.authority }).from(rulePacks)
  const entries = await Promise.all(
    authorities.map(async ({ authority }) => {
      const pack = await getCurrentPack(db, authority)
      return [authority, { pack, contents: await getPackContents(db, pack.id) }] as const
    }),
  )
  return new Map(entries)
}

async function getQueue(packs: CurrentPacks): Promise<QueueItemView[]> {
  const rows = await db
    .select({ change: ruleChanges, pack: rulePacks, update: regulatoryUpdates })
    .from(ruleChanges)
    .innerJoin(rulePacks, eq(rulePacks.id, ruleChanges.rulePackId))
    .leftJoin(regulatoryUpdates, eq(regulatoryUpdates.id, ruleChanges.regulatoryUpdateId))
    .where(eq(ruleChanges.state, 'pending'))
    .orderBy(desc(ruleChanges.createdAt))
  return rows.map(({ change, pack, update }) => {
    const current = packs.get(pack.authority)
    const currentVersion = current?.pack.version ?? pack.version
    return {
      id: change.id,
      createdAt: change.createdAt,
      update: update
        ? {
            status: 'linked',
            update: { id: update.id, title: update.title, url: update.url, source: update.source },
          }
        : { status: 'none' },
      authority: pack.authority,
      pack:
        currentVersion === pack.version
          ? { status: 'current', version: pack.version }
          : { status: 'stale', draftedVersion: pack.version, currentVersion },
      proposal: proposalView(change.kind, change.proposal, pack.authority, current?.contents),
    }
  })
}

function proposalView(
  kind: (typeof ruleChanges.$inferSelect)['kind'],
  stored: unknown,
  authority: Authority,
  contents: PackContents | undefined,
): ProposalView {
  const proposal = parseProposal(kind, stored)
  if (!proposal || !contents) return { status: 'invalid' }
  const applied = applyProposal(contents, proposal, authority, null)
  const { ruleCode, title } = subjectOf(proposal, contents)
  return {
    status: 'valid',
    action: proposal.action,
    ruleCode,
    title,
    rationale: proposal.rationale?.trim()
      ? { status: 'given', text: proposal.rationale.trim() }
      : { status: 'none' },
    diff: diffOf(proposal, contents),
    applies: applied.ok ? { status: 'ok' } : { status: 'blocked', reason: applied.reason },
  }
}

function subjectOf(
  proposal: RuleChangeProposal,
  contents: PackContents,
): { ruleCode: string; title: string } {
  switch (proposal.action) {
    case 'add_rule':
      return { ruleCode: proposal.code, title: proposal.title }
    case 'change_wording':
    case 'link_precedent':
    case 'retire_rule': {
      const rule = contents.rules.find((existing) => existing.code === proposal.ruleCode)
      return { ruleCode: proposal.ruleCode, title: rule?.title ?? proposal.ruleCode }
    }
    case 'set_policy_flag':
      return { ruleCode: proposal.key, title: proposal.key }
  }
}

/** Field-level before and after of the Rule as the current pack has it. */
function diffOf(proposal: RuleChangeProposal, contents: PackContents): DiffLine[] {
  switch (proposal.action) {
    case 'add_rule':
      return [
        added('Code', proposal.code),
        added('Title', proposal.title),
        added('Severity', proposal.defaultSeverity),
        added('Source', proposal.sourceText),
        added('Effective', proposal.effectiveDate),
        ...proposal.data.lexicon.map((entry) => added('Pattern', patternLabel(entry.pattern))),
        ...(proposal.data.judgeGuidance ? [added('Judge guidance', proposal.data.judgeGuidance)] : []),
      ]
    case 'change_wording': {
      const rule = contents.rules.find((existing) => existing.code === proposal.ruleCode)
      const lines: DiffLine[] = []
      if (proposal.title) lines.push(changed('Title', rule?.title ?? '', proposal.title))
      if (proposal.sourceText) lines.push(changed('Source', rule?.sourceText ?? '', proposal.sourceText))
      for (const entry of proposal.addPatterns) lines.push(added('Pattern', patternLabel(entry.pattern)))
      for (const pattern of proposal.removePatterns) lines.push(removed('Pattern', patternLabel(pattern)))
      if (proposal.judgeGuidance) {
        const before = typeof rule?.data.judgeGuidance === 'string' ? rule.data.judgeGuidance : ''
        lines.push(changed('Judge guidance', before, proposal.judgeGuidance))
      }
      return lines
    }
    case 'link_precedent':
      return [
        added('Precedent', `“${proposal.precedent.quotedText}”`),
        added('Cited in', `${proposal.precedent.company}, ${proposal.precedent.issuedOn}`),
      ]
    case 'retire_rule': {
      const rule = contents.rules.find((existing) => existing.code === proposal.ruleCode)
      return [removed('Rule', rule ? `${rule.code}: ${rule.title}` : proposal.ruleCode)]
    }
    case 'set_policy_flag': {
      const flag = contents.flags.find((existing) => existing.key === proposal.key)
      return [changed(proposal.key, flag?.enabled ? 'on' : 'off', proposal.enabled ? 'on' : 'off')]
    }
  }
}

function added(field: string, after: string): DiffLine {
  return { field, change: { status: 'added', after } }
}

function removed(field: string, before: string): DiffLine {
  return { field, change: { status: 'removed', before } }
}

function changed(field: string, before: string, after: string): DiffLine {
  return before ? { field, change: { status: 'changed', before, after } } : added(field, after)
}

/** A lexicon pattern as the phrase an operator reads: the spacing class becomes a space, escapes are dropped. */
function patternLabel(pattern: string): string {
  return pattern.replaceAll('[\\s-]+', ' ').replace(/\\(.)/g, '$1')
}

async function getDecided(packs: CurrentPacks): Promise<DecidedView[]> {
  const rows = await db
    .select({ change: ruleChanges, authority: rulePacks.authority, decidedBy: user.name })
    .from(ruleChanges)
    .innerJoin(rulePacks, eq(rulePacks.id, ruleChanges.rulePackId))
    .leftJoin(user, eq(user.id, ruleChanges.decidedById))
    .where(ne(ruleChanges.state, 'pending'))
    .orderBy(desc(ruleChanges.decidedAt))
    .limit(DECIDED_SHOWN)
  return rows.flatMap(({ change, authority, decidedBy }) => {
    if (change.state === 'pending' || !change.decidedAt) return []
    const proposal = parseProposal(change.kind, change.proposal)
    const contents = packs.get(authority)?.contents
    const title = proposal && contents ? subjectOf(proposal, contents).title : change.kind
    return [
      {
        id: change.id,
        state: change.state,
        authority,
        title,
        decidedAt: change.decidedAt,
        decidedBy: decidedBy ?? 'Operator',
        reason: change.decisionReason ? { status: 'given', text: change.decisionReason } : { status: 'none' },
      },
    ]
  })
}

async function getRecheckRuns(): Promise<RecheckRunView[]> {
  const runs = await db
    .select({ run: recheckRuns, pack: rulePacks })
    .from(recheckRuns)
    .innerJoin(rulePacks, eq(rulePacks.id, recheckRuns.rulePackId))
    .orderBy(desc(recheckRuns.startedAt))
    .limit(RUNS_SHOWN)
  if (runs.length === 0) return []
  const items = await db
    .select({
      item: recheckItems,
      adState: ads.state,
      organizationName: organization.name,
      fields: adVersions.fields,
    })
    .from(recheckItems)
    .innerJoin(ads, eq(ads.id, recheckItems.adId))
    .innerJoin(organization, eq(organization.id, ads.organizationId))
    .innerJoin(adVersions, eq(adVersions.id, recheckItems.adVersionId))
    .where(
      inArray(
        recheckItems.runId,
        runs.map(({ run }) => run.id),
      ),
    )
  return runs.map(({ run, pack }) => {
    const mine = items.filter(({ item }) => item.runId === run.id)
    const count = (outcome: (typeof recheckItems.$inferSelect)['outcome']) =>
      mine.filter(({ item }) => item.outcome === outcome).length
    return {
      id: run.id,
      authority: pack.authority,
      version: pack.version,
      trigger: run.trigger,
      state: runState(run),
      startedAt: run.startedAt,
      scope:
        run.changedRuleCodes.length === 0
          ? { status: 'no_finding_changes' }
          : run.changedRuleCodes.includes(ALL_RULES)
            ? { status: 'all_rules' }
            : { status: 'rules', codes: run.changedRuleCodes },
      counts: {
        checked: mine.filter(({ item }) => item.outcome !== 'pending').length,
        flagged: count('flagged'),
        unchanged: count('unchanged'),
        failed: count('failed'),
        skipped: count('skipped'),
      },
      flaggedAds: mine
        .filter(({ item }) => item.outcome === 'flagged')
        .map(({ item, adState, organizationName, fields }) => ({
          adId: item.adId,
          organizationName,
          label: adTitle(fields),
          currentState: adState,
          newFindings: item.newFindings,
        })),
    }
  })
}

function runState(run: typeof recheckRuns.$inferSelect): RecheckRunState {
  if (run.state === 'running' && Date.now() - run.startedAt.getTime() > RECHECK_STALL_MS) return 'interrupted'
  return run.state
}

async function getDraftableUpdates(): Promise<DraftableUpdateView[]> {
  const rows = await db
    .select({ update: regulatoryUpdates, draft: ruleChangeDrafts })
    .from(regulatoryUpdates)
    .leftJoin(ruleChangeDrafts, eq(ruleChangeDrafts.regulatoryUpdateId, regulatoryUpdates.id))
    .where(and(isNull(regulatoryUpdates.clusterOfId), ne(regulatoryUpdates.state, 'duplicate')))
    .orderBy(desc(regulatoryUpdates.publishedAt))
    .limit(UPDATES_SHOWN)
  return rows.map(({ update, draft }) => ({
    id: update.id,
    title: update.title,
    url: update.url,
    source: update.source,
    publishedAt: update.publishedAt,
    draft: draftStatus(draft),
  }))
}

function draftStatus(draft: typeof ruleChangeDrafts.$inferSelect | null): DraftStatus {
  if (!draft) return { status: 'not_drafted' }
  switch (draft.state) {
    case 'drafting':
      return { status: 'drafting' }
    case 'drafted':
      return { status: 'drafted', count: draft.drafted }
    case 'no_changes':
      return { status: 'no_changes' }
    case 'failed':
      return { status: 'failed', reason: draft.failure ?? 'ai_unavailable' }
  }
}
