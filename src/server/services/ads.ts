import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import { check, type CheckResult } from '../compliance'
import { db } from '../db/client'
import {
  adVersions,
  ads,
  auditLog,
  brands,
  CHANNELS,
  checks,
  findings,
  habitEvents,
  justifications,
  reviews,
  workflowSteps,
} from '../db/schema'
import { transition, type AdEvent, type LifecycleActor, type LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'
import type { AdState } from '../domain/states'
import type { CheckVerdict } from '../domain/verdict'
import { getCheckRun, type CheckSubject } from './ads-check'
import { fieldsOverLimit, groupsMissingFields, normalizeFields } from './ads-fields'
import { auditActorOf, recordAuditEntry } from './audit'

/** Owned by #5: the Ad editor, lifecycle services, Quick Check and the full Check on submit. */

export type AdsReason =
  | CommonReason
  | LifecycleReason
  | AiReason
  | 'character_limit_exceeded'
  | 'check_failed'
  | 'required_field_missing'

export { QUICK_CHECK_DEBOUNCE_MS } from './ads-fields'

/** A queued or running full Check older than this is treated as interrupted (server restart) and can be retried. */
export const FULL_CHECK_STALL_MS = 3 * 60_000

const adFields = z.record(z.string(), z.string())

/** A Check started for the Ad; the caller enqueues the full-Check workflow with these keys. */
export type QueuedCheck = { checkId: string; adVersionId: string; idempotencyKey: string }

export const createAdInput = z.object({
  brandId: z.string(),
  channel: z.enum(CHANNELS),
  fields: adFields,
  destinationUrl: z.url().optional(),
})
export async function createAd(
  actor: Actor,
  input: z.infer<typeof createAdInput>,
  /** Saving a Variant (#17) records the Brief it came from; Ads written by hand are manual. */
  provenance: { origin: 'manual' | 'generated'; briefId?: string } = { origin: 'manual' },
): Promise<Result<{ adId: string; adVersionId: string }, AdsReason>> {
  if (!isAuthorRole(actor)) return err('forbidden_role')
  return db.transaction(async (tx) => {
    const brandId = await getBrandIdInOrganization(tx, actor, input.brandId)
    if (!brandId) return err('not_found')
    const ad = inserted(
      await tx
        .insert(ads)
        .values({
          organizationId: actor.organizationId,
          brandId,
          channel: input.channel,
          briefId: provenance.briefId,
          createdById: actor.userId,
        })
        .returning({ id: ads.id }),
    )
    const version = inserted(
      await tx
        .insert(adVersions)
        .values({
          organizationId: actor.organizationId,
          adId: ad.id,
          versionNumber: 1,
          origin: provenance.origin,
          fields: normalizeFields(input.channel, input.fields),
          destinationUrl: input.destinationUrl ?? null,
          authorId: actor.userId,
        })
        .returning({ id: adVersions.id }),
    )
    await audit(tx, actor, 'ad_created', 'ad', ad.id, { adVersionId: version.id, channel: input.channel })
    return ok({ adId: ad.id, adVersionId: version.id })
  })
}

/** Any edit creates a new Ad Version and voids the prior Review (#1 story 47). */
export const editAdInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  fields: adFields,
  destinationUrl: z.url().optional(),
})
export async function editAd(
  actor: Actor,
  input: z.infer<typeof editAdInput>,
  /** Applying a Rewrite (#12) records where the Ad Version came from; the editor's own saves are manual. */
  provenance: { origin: 'manual' | 'rewrite' } = { origin: 'manual' },
): Promise<Result<{ adVersionId: string }, AdsReason>> {
  const current = await getCurrent(actor, input.adId, input.expectedAdVersionId)
  if (!current.ok) return current
  const { ad, version } = current.value
  const next = transition(lifecycleAd(ad, version), { type: 'edit' }, memberOf(actor))
  if (!next.ok) return next
  return db.transaction(async (tx) => {
    const moved = await moveAd(tx, ad, next.value, { nextVersion: true })
    if (!moved) return err('stale_version')
    const created = inserted(
      await tx
        .insert(adVersions)
        .values({
          organizationId: actor.organizationId,
          adId: ad.id,
          versionNumber: ad.currentVersionNumber + 1,
          origin: provenance.origin,
          fields: normalizeFields(ad.channel, input.fields),
          imagePath: version.imagePath,
          destinationUrl: input.destinationUrl ?? null,
          authorId: actor.userId,
        })
        .returning({ id: adVersions.id }),
    )
    await supersedePriorVersion(tx, version.id)
    await audit(tx, actor, 'ad_edited', 'ad', ad.id, {
      fromAdVersionId: version.id,
      adVersionId: created.id,
      fromState: ad.state,
    })
    return ok({ adVersionId: created.id })
  })
}

export type QuickCheckOutcome = { checkId: string; result: CheckResult }

/** Advisory only; never counts as the Verdict. Checks the editor's unsaved text, so Findings are not stored. */
export const runQuickCheckInput = z.object({ adId: z.string(), channel: z.enum(CHANNELS), fields: adFields })
export async function runQuickCheck(
  actor: Actor,
  input: z.infer<typeof runQuickCheckInput>,
): Promise<Result<QuickCheckOutcome, AdsReason>> {
  const found = await getAdWithCurrentVersion(actor.organizationId, input.adId)
  if (!found) return err('not_found')
  const { ad, version } = found
  const result = await runEngine(
    {
      organizationId: actor.organizationId,
      brandId: ad.brandId,
      adVersion: {
        id: version.id,
        channel: ad.channel,
        fields: normalizeFields(ad.channel, input.fields),
        imagePath: version.imagePath,
        destinationUrl: version.destinationUrl,
      },
    },
    'skip',
  )
  if (!result.ok) return result
  const row = inserted(
    await db
      .insert(checks)
      .values({
        organizationId: actor.organizationId,
        adVersionId: version.id,
        kind: 'quick',
        state: checkStateFor(result.value),
        ...resultColumns(result.value),
        idempotencyKey: `quick:${crypto.randomUUID()}`,
        startedAt: new Date(),
        completedAt: new Date(),
      })
      .returning({ id: checks.id }),
  )
  await db
    .insert(habitEvents)
    .values({ organizationId: actor.organizationId, userId: actor.userId, event: 'quick_check_run' })
  await recordAuditEntry(db, auditActorOf(actor), {
    action: 'quick_check_run',
    subject: { type: 'ad', id: ad.id },
    details: { adVersionId: version.id, checkId: row.id, verdict: result.value.overallVerdict },
  })
  return ok({ checkId: row.id, result: result.value })
}

export const runFullCheckInput = z.object({ adVersionId: z.string(), idempotencyKey: z.string() })
/**
 * Called by the full-Check workflow; the result is saved with the Ad Version. Re-running with the same key
 * returns the stored outcome, so a retried workflow step never checks twice.
 */
export async function runFullCheck(
  actor: Actor | SystemActor,
  input: z.infer<typeof runFullCheckInput>,
): Promise<Result<{ checkId: string; verdict: CheckVerdict }, AdsReason>> {
  const queued = await getQueuedCheck(input.idempotencyKey, input.adVersionId)
  if (!queued) return err('not_found')
  if (!isSystem(actor) && actor.organizationId !== queued.organizationId) return err('not_found')
  const settled = settledOutcome(queued)
  if (settled) return settled
  const found = await getAdWithVersion(queued.organizationId, queued.adVersionId)
  if (!found) return err('not_found')
  await db.update(checks).set({ state: 'running', startedAt: new Date() }).where(eq(checks.id, queued.id))
  const result = await runEngine(
    {
      organizationId: queued.organizationId,
      brandId: found.ad.brandId,
      adVersion: {
        id: found.version.id,
        channel: found.ad.channel,
        fields: found.version.fields,
        imagePath: found.version.imagePath,
        destinationUrl: found.version.destinationUrl,
      },
    },
    'scan',
  )
  if (!result.ok) {
    await failCheck(queued.id, found.ad.id, found.version.id)
    await recordAuditEntry(
      db,
      { kind: 'system', organizationId: queued.organizationId },
      {
        action: 'full_check_failed',
        subject: { type: 'ad', id: found.ad.id },
        details: { adVersionId: found.version.id, checkId: queued.id },
      },
    )
    return err('check_failed')
  }
  return saveFullCheck(queued.id, found, result.value)
}

export const submitAdVersionInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  justifications: z.array(z.object({ findingId: z.string(), text: z.string().trim().min(1) })),
  idempotencyKey: z.string(),
})

export type SubmitOutcome = { status: 'check_queued'; check: QueuedCheck } | { status: 'in_review' }

/**
 * Submitting a Draft starts the full Check (the caller enqueues the workflow). Submitting a checked Ad moves
 * it to In review: Compliant directly, Non-compliant only with a Justification per S2/S3 Finding. A repeated
 * idempotency key (double submit) returns the first outcome.
 */
export async function submitAdVersion(
  actor: Actor,
  input: z.infer<typeof submitAdVersionInput>,
): Promise<Result<{ adVersionId: string; outcome: SubmitOutcome }, AdsReason>> {
  const stepKey = `submit:${input.idempotencyKey}`
  const replay = await getStepResult<{ adVersionId: string; outcome: SubmitOutcome }>(stepKey)
  if (replay) return ok(replay)
  const current = await getCurrent(actor, input.adId, input.expectedAdVersionId)
  if (!current.ok) return current
  const result =
    current.value.ad.state === 'draft'
      ? await startFullCheck(actor, current.value, input.idempotencyKey)
      : await submitChecked(actor, current.value, input.justifications)
  if (result.ok) await saveStep(stepKey, 'submit_ad_version', result.value)
  return result
}

export const retryFullCheckInput = z.object({
  adId: z.string(),
  expectedAdVersionId: z.string(),
  idempotencyKey: z.string(),
})
/**
 * Runs the full Check again when the last one could not run every checker (check_incomplete) or was
 * interrupted (a queued or running Check older than FULL_CHECK_STALL_MS). The caller enqueues the workflow.
 */
export async function retryFullCheck(
  actor: Actor,
  input: z.infer<typeof retryFullCheckInput>,
): Promise<Result<{ adVersionId: string; check: QueuedCheck }, AdsReason>> {
  if (!isAuthorRole(actor)) return err('forbidden_role')
  const current = await getCurrent(actor, input.adId, input.expectedAdVersionId)
  if (!current.ok) return current
  const { ad, version } = current.value
  const path = await retryPath(ad.state, version.id)
  if (!path.ok) return path
  const lifecycle = lifecycleAd(ad, version)
  const events: { event: AdEvent; by: LifecycleActor }[] =
    path.value === 'recheck'
      ? [{ event: { type: 'recheck' }, by: SYSTEM }]
      : [
          { event: { type: 'check_failed' }, by: SYSTEM },
          { event: { type: 'start_check' }, by: memberOf(actor) },
        ]
  let state: AdState = lifecycle.state
  for (const step of events) {
    const next = transition({ ...lifecycle, state }, step.event, step.by)
    if (!next.ok) return next
    state = next.value
  }
  return db.transaction(async (tx) => {
    await tx
      .update(checks)
      .set({ state: 'failed', completedAt: new Date() })
      .where(and(eq(checks.adVersionId, version.id), eq(checks.kind, 'full'), inArray(checks.state, ACTIVE)))
    const moved = await moveAd(tx, ad, state, { nextVersion: false })
    if (!moved) return err('stale_version')
    const queued = await queueCheck(tx, actor.organizationId, version.id, `retry:${input.idempotencyKey}`)
    await audit(tx, actor, 'full_check_retried', 'ad', ad.id, {
      adVersionId: version.id,
      checkId: queued.checkId,
    })
    return ok({ adVersionId: version.id, check: queued })
  })
}

// ---------------------------------------------------------------------------------------------------------
// Submit

type Current = { ad: AdRow; version: AdVersionRow }

async function startFullCheck(
  actor: Actor,
  { ad, version }: Current,
  idempotencyKey: string,
): Promise<Result<{ adVersionId: string; outcome: SubmitOutcome }, AdsReason>> {
  if (groupsMissingFields(ad.channel, version.fields).length > 0) return err('required_field_missing')
  if (fieldsOverLimit(ad.channel, version.fields).length > 0) return err('character_limit_exceeded')
  const next = transition(lifecycleAd(ad, version), { type: 'start_check' }, memberOf(actor))
  if (!next.ok) return next
  return db.transaction(async (tx) => {
    const moved = await moveAd(tx, ad, next.value, { nextVersion: false })
    if (!moved) return err(await reasonForLostRace(ad.id, ad.currentVersionNumber))
    const queued = await queueCheck(tx, actor.organizationId, version.id, `submit:${idempotencyKey}`)
    await audit(tx, actor, 'ad_submitted', 'ad', ad.id, { adVersionId: version.id, checkId: queued.checkId })
    return ok({ adVersionId: version.id, outcome: { status: 'check_queued', check: queued } })
  })
}

async function submitChecked(
  actor: Actor,
  { ad, version }: Current,
  provided: z.infer<typeof submitAdVersionInput>['justifications'],
): Promise<Result<{ adVersionId: string; outcome: SubmitOutcome }, AdsReason>> {
  const needing = await getFindingsNeedingJustification(version.id)
  const neededIds = new Set(needing.map((finding) => finding.id))
  const usable = provided.filter((entry) => neededIds.has(entry.findingId))
  const justifiedIds = new Set(usable.map((entry) => entry.findingId))
  const event: AdEvent = { type: 'submit', unjustifiedFindingCount: neededIds.size - justifiedIds.size }
  const next = transition(lifecycleAd(ad, version), event, memberOf(actor))
  if (!next.ok) return next
  return db.transaction(async (tx) => {
    const moved = await moveAd(tx, ad, next.value, { nextVersion: false })
    if (!moved) return err(await reasonForLostRace(ad.id, ad.currentVersionNumber))
    if (usable.length > 0) {
      await tx.insert(justifications).values(
        usable.map((entry) => ({
          organizationId: actor.organizationId,
          findingId: entry.findingId,
          authorId: actor.userId,
          text: entry.text,
        })),
      )
      await tx
        .update(findings)
        .set({ state: 'justified' })
        .where(inArray(findings.id, [...justifiedIds]))
    }
    await audit(tx, actor, 'ad_sent_to_review', 'ad', ad.id, {
      adVersionId: version.id,
      justifiedFindingIds: [...justifiedIds],
    })
    return ok({ adVersionId: version.id, outcome: { status: 'in_review' } })
  })
}

/** Open S2 and S3 Findings from the newest full Check of this Ad Version. S4 never needs a Justification. */
async function getFindingsNeedingJustification(adVersionId: string) {
  const latest = await getLatestFullCheck(adVersionId)
  if (!latest) return []
  return db
    .select({ id: findings.id })
    .from(findings)
    .where(
      and(
        eq(findings.checkId, latest.id),
        eq(findings.state, 'open'),
        inArray(findings.displaySeverity, ['S2', 'S3']),
      ),
    )
}

/** After a lost compare-and-set, say whether another tab saved a new Ad Version or a Check already started. */
async function reasonForLostRace(adId: string, expectedVersionNumber: number): Promise<AdsReason> {
  const [row] = await db
    .select({ state: ads.state, currentVersionNumber: ads.currentVersionNumber })
    .from(ads)
    .where(eq(ads.id, adId))
  if (!row || row.currentVersionNumber !== expectedVersionNumber) return 'stale_version'
  return row.state === 'checking' ? 'check_in_progress' : 'invalid_transition'
}

// ---------------------------------------------------------------------------------------------------------
// Full Check

const ACTIVE = ['queued', 'running'] as const

async function retryPath(
  state: AdState,
  adVersionId: string,
): Promise<Result<'recheck' | 'restart', AdsReason>> {
  if (state === 'check_incomplete') return ok('recheck')
  if (state !== 'checking') return err('invalid_transition')
  const active = await getLatestFullCheck(adVersionId)
  const stalledBefore = new Date(Date.now() - FULL_CHECK_STALL_MS)
  const stalled =
    !active ||
    !isActiveCheck(active.state) ||
    (active.startedAt ?? active.createdAt).getTime() < stalledBefore.getTime()
  return stalled ? ok('restart') : err('check_in_progress')
}

function isActiveCheck(state: CheckRow['state']): boolean {
  return state === 'queued' || state === 'running'
}

async function queueCheck(
  tx: Tx,
  organizationId: string,
  adVersionId: string,
  key: string,
): Promise<QueuedCheck> {
  const idempotencyKey = `${key}:full-check`
  const row = inserted(
    await tx
      .insert(checks)
      .values({ organizationId, adVersionId, kind: 'full', state: 'queued', idempotencyKey })
      .returning({ id: checks.id }),
  )
  return { checkId: row.id, adVersionId, idempotencyKey }
}

async function getQueuedCheck(idempotencyKey: string, adVersionId: string) {
  const [row] = await db
    .select()
    .from(checks)
    .where(and(eq(checks.idempotencyKey, idempotencyKey), eq(checks.adVersionId, adVersionId)))
  return row
}

function settledOutcome(
  row: CheckRow,
): Result<{ checkId: string; verdict: CheckVerdict }, AdsReason> | undefined {
  switch (row.state) {
    case 'queued':
    case 'running':
      return undefined
    case 'failed':
      return err('check_failed')
    case 'completed':
    case 'completed_with_gaps':
      return row.overallVerdict ? ok({ checkId: row.id, verdict: row.overallVerdict }) : err('check_failed')
  }
}

/** Runs the engine; an infrastructure failure (database, unexpected bug) becomes `check_failed`. */
async function runEngine(
  subject: CheckSubject,
  destination: 'scan' | 'skip',
): Promise<Result<CheckResult, AdsReason>> {
  try {
    const run = await getCheckRun(subject, { destination })
    return ok(await check(run.input, run.options))
  } catch (error) {
    console.error('Check failed for Ad Version', subject.adVersion.id, error)
    return err('check_failed')
  }
}

async function saveFullCheck(
  checkId: string,
  { ad, version }: Current,
  result: CheckResult,
): Promise<Result<{ checkId: string; verdict: CheckVerdict }, AdsReason>> {
  return db.transaction(async (tx) => {
    if (result.findings.length > 0) {
      await tx.insert(findings).values(
        result.findings.map((finding) => ({
          organizationId: ad.organizationId,
          checkId,
          adVersionId: version.id,
          ruleId: finding.ruleId,
          layer: finding.layer,
          severity: finding.severity,
          displaySeverity: finding.displaySeverity,
          confidence: finding.confidence,
          span: finding.span,
          citation: finding.citation,
          message: finding.message,
        })),
      )
    }
    await tx
      .update(checks)
      .set({
        state: checkStateFor(result),
        ...resultColumns(result),
        completedAt: new Date(),
      })
      .where(eq(checks.id, checkId))
    await recordAuditEntry(
      tx,
      { kind: 'system', organizationId: ad.organizationId },
      {
        action: 'full_check_completed',
        subject: { type: 'ad', id: ad.id },
        details: {
          adVersionId: version.id,
          checkId,
          verdict: result.overallVerdict,
          completeness: result.completeness,
          findingCount: result.findings.length,
        },
      },
    )
    await settleAd(tx, ad.id, version.id, { type: 'check_completed', verdict: result.overallVerdict })
    return ok({ checkId, verdict: result.overallVerdict })
  })
}

async function failCheck(checkId: string, adId: string, adVersionId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(checks).set({ state: 'failed', completedAt: new Date() }).where(eq(checks.id, checkId))
    await settleAd(tx, adId, adVersionId, { type: 'check_failed' })
  })
}

/** Applies a system Check event, only while the Ad is still checking this Ad Version. */
async function settleAd(tx: Tx, adId: string, adVersionId: string, event: AdEvent): Promise<void> {
  const [row] = await tx
    .select({ ad: ads, versionId: adVersions.id })
    .from(ads)
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .where(eq(ads.id, adId))
  if (!row || row.versionId !== adVersionId) return
  const next = transition({ state: row.ad.state, authorId: row.ad.createdById }, event, SYSTEM)
  if (!next.ok) return
  await moveAd(tx, row.ad, next.value, { nextVersion: false })
  await tx.insert(auditLog).values({
    organizationId: row.ad.organizationId,
    actorKind: 'system',
    action: event.type,
    subjectType: 'ad',
    subjectId: adId,
    details: { adVersionId, toState: next.value },
  })
}

function checkStateFor(result: CheckResult): 'completed' | 'completed_with_gaps' {
  return result.completeness === 'complete' ? 'completed' : 'completed_with_gaps'
}

/** The Verdicts, coverage and provenance (Rule Pack versions, judge model and prompt hash) of a Check. */
function resultColumns(result: CheckResult) {
  const { judge, rulePackVersions } = result.provenance
  return {
    regulatoryVerdict: result.verdicts.regulatory,
    platformVerdict: result.verdicts.platform,
    overallVerdict: result.overallVerdict,
    coverage: [...result.coverage],
    rulePackVersions: rulePackVersions as Record<string, number>,
    model: judge.status === 'called' ? judge.model : null,
    promptHash: judge.status === 'called' ? judge.promptHash : null,
  }
}

async function getLatestFullCheck(adVersionId: string) {
  const [row] = await db
    .select()
    .from(checks)
    .where(and(eq(checks.adVersionId, adVersionId), eq(checks.kind, 'full')))
    .orderBy(desc(checks.createdAt))
    .limit(1)
  return row
}

// ---------------------------------------------------------------------------------------------------------
// Ads and versions

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type AdRow = typeof ads.$inferSelect
type AdVersionRow = typeof adVersions.$inferSelect
type CheckRow = typeof checks.$inferSelect

const SYSTEM: LifecycleActor = { kind: 'system' }
const AUTHOR_ROLES = new Set<Actor['role']>(['marketer', 'admin'])

function isAuthorRole(actor: Actor): boolean {
  return AUTHOR_ROLES.has(actor.role)
}

function isSystem(actor: Actor | SystemActor): actor is SystemActor {
  return 'kind' in actor && actor.kind === 'system'
}

function memberOf(actor: Actor): LifecycleActor {
  return { kind: 'member', userId: actor.userId, role: actor.role }
}

/** The lifecycle's author is the author of the Ad Version being decided on. */
function lifecycleAd(ad: AdRow, version: AdVersionRow) {
  return { state: ad.state, authorId: version.authorId }
}

/** The Ad and its current Ad Version, refusing with `stale_version` when the caller saw an older one. */
async function getCurrent(
  actor: Actor,
  adId: string,
  expectedAdVersionId: string,
): Promise<Result<Current, AdsReason>> {
  const found = await getAdWithCurrentVersion(actor.organizationId, adId)
  if (!found) return err('not_found')
  if (found.version.id !== expectedAdVersionId) return err('stale_version')
  return ok(found)
}

async function getAdWithCurrentVersion(organizationId: string, adId: string): Promise<Current | undefined> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(ads)
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .where(and(eq(ads.id, adId), eq(ads.organizationId, organizationId)))
  return row
}

async function getAdWithVersion(organizationId: string, adVersionId: string): Promise<Current | undefined> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(adVersions.id, adVersionId), eq(ads.organizationId, organizationId)))
  return row
}

/**
 * Compare-and-set on the Ad: moves it to `state` only if nobody changed its state or Ad Version since it was
 * read. Returns false when another tab or a double submit got there first.
 */
async function moveAd(
  tx: Tx,
  ad: AdRow,
  state: AdState,
  options: { nextVersion: boolean },
): Promise<boolean> {
  const moved = await tx
    .update(ads)
    .set({
      state,
      currentVersionNumber: options.nextVersion ? ad.currentVersionNumber + 1 : ad.currentVersionNumber,
    })
    .where(
      and(eq(ads.id, ad.id), eq(ads.state, ad.state), eq(ads.currentVersionNumber, ad.currentVersionNumber)),
    )
    .returning({ id: ads.id })
  return moved.length > 0
}

/** A new Ad Version voids any pending Review and supersedes the prior version's open Findings. */
async function supersedePriorVersion(tx: Tx, priorVersionId: string): Promise<void> {
  await tx
    .update(reviews)
    .set({ state: 'void' })
    .where(and(eq(reviews.adVersionId, priorVersionId), eq(reviews.state, 'pending')))
  await tx
    .update(findings)
    .set({ state: 'superseded' })
    .where(and(eq(findings.adVersionId, priorVersionId), inArray(findings.state, ['open', 'justified'])))
}

async function getBrandIdInOrganization(tx: Tx, actor: Actor, brandId: string): Promise<string | undefined> {
  const [brand] = await tx
    .select({ id: brands.id })
    .from(brands)
    .where(and(eq(brands.id, brandId), eq(brands.organizationId, actor.organizationId)))
  return brand?.id
}

/** An insert with RETURNING always yields its row; an empty result is a database bug. */
function inserted<T>(rows: T[]): T {
  const row = rows[0]
  if (!row) throw new Error('Insert returned no row')
  return row
}

async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  subjectType: string,
  subjectId: string,
  details: Record<string, unknown>,
): Promise<void> {
  await tx.insert(auditLog).values({
    organizationId: actor.organizationId,
    actorKind: 'member',
    actorId: actor.userId,
    action,
    subjectType,
    subjectId,
    details,
  })
}

// ---------------------------------------------------------------------------------------------------------
// Idempotency

async function getStepResult<T>(idempotencyKey: string): Promise<T | undefined> {
  const [row] = await db
    .select({ result: workflowSteps.result })
    .from(workflowSteps)
    .where(eq(workflowSteps.idempotencyKey, idempotencyKey))
  return row ? (row.result as T) : undefined
}

async function saveStep(idempotencyKey: string, step: string, result: unknown): Promise<void> {
  await db.insert(workflowSteps).values({ idempotencyKey, step, result }).onConflictDoNothing()
}
