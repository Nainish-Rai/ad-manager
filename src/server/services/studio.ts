import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import type { CheckResult } from '../compliance'
import { db } from '../db/client'
import {
  auditLog,
  brands,
  briefs,
  CHANNELS,
  CLAIMS_MODES,
  variantRuns,
  variants,
  workflowSteps,
} from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor, SystemActor } from '../domain/roles'
import {
  generateVariants as generateVariantCopy,
  VARIANTS_PER_BRIEF,
  type VariantFailure,
  type VariantFields,
  type VariantUpdate,
} from '../generation/variants'
import { createAd } from './ads'
import { getCheckRun } from './ads-check'
import { CHANNEL_FIELDS, CHANNEL_LABELS, type Channel } from './ads-fields'
import { getBrands } from './brands'
import { getClaimsForCheck } from './claims'

/** Owned by #17: Brief to Variants with approved-claims-only generation. */

export type StudioReason =
  CommonReason | AiReason | VariantFailure | 'no_approved_claims' | 'fix_loop_exhausted' | 'variant_not_ready'

export { MAX_FIX_LOOP_ROUNDS } from '../generation/variants'
export { VARIANTS_PER_BRIEF }

/** A run still queued or running after this long was interrupted (server restart); the Studio offers a new run. */
export const VARIANT_RUN_STALL_MS = 15 * 60_000
/** How many earlier runs the Studio lists. */
export const RECENT_RUNS_SHOWN = 5

export const createBriefInput = z.object({
  brandId: z.string(),
  audience: z.string().trim().min(1).max(300),
  angle: z.string().trim().min(1).max(300),
  channel: z.enum(CHANNELS),
})
export async function createBrief(
  actor: Actor,
  input: z.infer<typeof createBriefInput>,
): Promise<Result<{ briefId: string }, StudioReason>> {
  if (!canWrite(actor)) return err('forbidden_role')
  const [brand] = await db
    .select({ id: brands.id })
    .from(brands)
    .where(and(eq(brands.id, input.brandId), eq(brands.organizationId, actor.organizationId)))
  if (!brand) return err('not_found')
  const [brief] = await db
    .insert(briefs)
    .values({ organizationId: actor.organizationId, createdById: actor.userId, ...input })
    .returning({ id: briefs.id })
  if (!brief) throw new Error('Insert returned no row')
  return ok({ briefId: brief.id })
}

export const generateVariantsInput = z.object({ briefId: z.string(), idempotencyKey: z.string() })
/**
 * Starts a run of VARIANTS_PER_BRIEF Variants for the Brief; the caller enqueues the generation workflow with
 * the run id. A repeated idempotency key (double submit) returns the first run.
 */
export async function generateVariants(
  actor: Actor,
  input: z.infer<typeof generateVariantsInput>,
): Promise<Result<{ runId: string }, StudioReason>> {
  if (!canWrite(actor)) return err('forbidden_role')
  const [replay] = await db
    .select({ id: variantRuns.id, organizationId: variantRuns.organizationId })
    .from(variantRuns)
    .where(eq(variantRuns.idempotencyKey, input.idempotencyKey))
  if (replay)
    return replay.organizationId === actor.organizationId ? ok({ runId: replay.id }) : err('not_found')
  const [brief] = await db
    .select()
    .from(briefs)
    .where(and(eq(briefs.id, input.briefId), eq(briefs.organizationId, actor.organizationId)))
  if (!brief) return err('not_found')
  const claims = await getClaimsForCheck(actor, { brandId: brief.brandId })
  const claimsMode = claims.claims.approved.length > 0 ? 'approved_claims' : 'no_claims'
  return db.transaction(async (tx) => {
    const [run] = await tx
      .insert(variantRuns)
      .values({
        organizationId: actor.organizationId,
        briefId: brief.id,
        claimsMode,
        idempotencyKey: input.idempotencyKey,
        createdById: actor.userId,
      })
      .returning({ id: variantRuns.id })
    if (!run) throw new Error('Insert returned no row')
    await tx.insert(variants).values(
      Array.from({ length: VARIANTS_PER_BRIEF }, (_, position) => ({
        organizationId: actor.organizationId,
        runId: run.id,
        position,
      })),
    )
    await tx.insert(auditLog).values({
      organizationId: actor.organizationId,
      actorKind: 'member',
      actorId: actor.userId,
      action: 'variants_requested',
      subjectType: 'brief',
      subjectId: brief.id,
      details: { runId: run.id, claimsMode },
    })
    return ok({ runId: run.id })
  })
}

export const runVariantGenerationInput = z.object({ runId: z.string() })
/**
 * Called by the generation workflow. Moves the run from queued to running first, so a repeated call (a retried
 * workflow step) never generates twice, then stores each Variant's progress as it happens.
 */
export async function runVariantGeneration(
  actor: SystemActor,
  input: z.infer<typeof runVariantGenerationInput>,
): Promise<Result<{ runId: string }, StudioReason>> {
  const claimed = await db
    .update(variantRuns)
    .set({ state: 'running', startedAt: new Date() })
    .where(and(eq(variantRuns.id, input.runId), eq(variantRuns.state, 'queued')))
    .returning()
  const run = claimed[0]
  if (!run) return ok({ runId: input.runId })
  try {
    const outcome = await generateForRun(run)
    if (!outcome.ok) {
      await failRun(run.id, outcome.reason)
      return outcome
    }
    await db.update(variantRuns).set({ state: 'done' }).where(eq(variantRuns.id, run.id))
    return ok({ runId: run.id })
  } catch (error) {
    console.error('Variant generation failed for run', run.id, actor.workflow, error)
    await failRun(run.id, 'check_failed')
    return err('check_failed')
  }
}

export const saveVariantsAsAdsInput = z.object({
  runId: z.string(),
  variantIds: z.array(z.string()).min(1),
})
/**
 * Saves finished Variants as Draft Ads through the ads service, each with its first Ad Version. A Variant
 * already saved returns its Ad, so a double click never creates two Ads for one Variant.
 */
export async function saveVariantsAsAds(
  actor: Actor,
  input: z.infer<typeof saveVariantsAsAdsInput>,
): Promise<Result<{ adIds: string[] }, StudioReason>> {
  if (!canWrite(actor)) return err('forbidden_role')
  const [row] = await db
    .select({ run: variantRuns, brief: briefs })
    .from(variantRuns)
    .innerJoin(briefs, eq(briefs.id, variantRuns.briefId))
    .where(and(eq(variantRuns.id, input.runId), eq(variantRuns.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const chosen = await db
    .select()
    .from(variants)
    .where(and(eq(variants.runId, row.run.id), inArray(variants.id, input.variantIds)))
    .orderBy(asc(variants.position))
  if (chosen.length !== new Set(input.variantIds).size) return err('not_found')
  if (chosen.some((variant) => !isFinished(variant.state) || !variant.fields)) return err('variant_not_ready')
  const adIds: string[] = []
  for (const variant of chosen) {
    const saved = await saveVariant(actor, row.brief, variant)
    if (!saved.ok) return saved
    adIds.push(saved.value)
  }
  return ok({ adIds })
}

// ---------------------------------------------------------------------------------------------------------
// Queries

export type StudioBrand = { id: string; name: string; approvedClaimCount: number; profileIncomplete: boolean }

export type VariantCheckView = Pick<
  CheckResult,
  'verdicts' | 'overallVerdict' | 'coverage' | 'completeness'
> & { findings: (CheckResult['findings'][number] & { id: string })[] }

export type VariantView = { id: string; position: number } & (
  | { status: 'drafting' }
  | { status: 'checking'; round: number; fields: VariantFields }
  | {
      status: 'done' | 'done_with_findings'
      round: number
      fields: VariantFields
      check: VariantCheckView
      saved: { status: 'saved'; adId: string } | { status: 'not_saved' }
    }
  | { status: 'failed'; reason: StudioReason }
)

export type RunState =
  | { status: 'queued' | 'running'; stalled: boolean }
  | { status: 'done' }
  | { status: 'failed'; reason: StudioReason }

export type RunView = {
  id: string
  brief: { id: string; brandName: string; audience: string; angle: string; channel: Channel }
  claimsMode: (typeof CLAIMS_MODES)[number]
  createdAt: Date
  state: RunState
  variants: readonly VariantView[]
}

export type RunSummary = { id: string; brandName: string; angle: string; channel: Channel; createdAt: Date }

export type Studio = {
  brands: readonly StudioBrand[]
  recentRuns: readonly RunSummary[]
  run: { status: 'none' } | { status: 'found'; run: RunView }
}

export const getStudioInput = z.object({ runId: z.string().optional() })
/** The Brief form's Brands and the Marketer's newest run (or the one asked for), so a returning Marketer finds it. */
export async function getStudio(
  actor: Actor,
  input: z.infer<typeof getStudioInput>,
): Promise<Result<Studio, StudioReason>> {
  if (!canWrite(actor)) return err('forbidden_role')
  const brandList = await getBrands(actor)
  // Listing Brands has no expected failure; a Reason here is a bug in the brands service.
  if (!brandList.ok) throw new Error(`Could not list Brands: ${brandList.reason}`)
  const studioBrands = await Promise.all(
    brandList.value.map(async (brand) => {
      const claims = await getClaimsForCheck(actor, { brandId: brand.id })
      return {
        id: brand.id,
        name: brand.name,
        approvedClaimCount: claims.claims.approved.length,
        profileIncomplete: brand.profileStatus === 'incomplete',
      }
    }),
  )
  const recentRuns = await getRecentRuns(actor)
  const runId = input.runId ?? recentRuns[0]?.id
  const run = runId ? await getRunView(actor, runId) : undefined
  if (input.runId && !run) return err('not_found')
  return ok({
    brands: studioBrands,
    recentRuns,
    run: run ? { status: 'found', run } : { status: 'none' },
  })
}

async function getRecentRuns(actor: Actor): Promise<RunSummary[]> {
  const rows = await db
    .select({ run: variantRuns, brief: briefs, brandName: brands.name })
    .from(variantRuns)
    .innerJoin(briefs, eq(briefs.id, variantRuns.briefId))
    .innerJoin(brands, eq(brands.id, briefs.brandId))
    .where(
      and(eq(variantRuns.organizationId, actor.organizationId), eq(variantRuns.createdById, actor.userId)),
    )
    .orderBy(desc(variantRuns.createdAt))
    .limit(RECENT_RUNS_SHOWN)
  return rows.map(({ run, brief, brandName }) => ({
    id: run.id,
    brandName,
    angle: brief.angle,
    channel: brief.channel,
    createdAt: run.createdAt,
  }))
}

async function getRunView(actor: Actor, runId: string): Promise<RunView | undefined> {
  const [row] = await db
    .select({ run: variantRuns, brief: briefs, brandName: brands.name })
    .from(variantRuns)
    .innerJoin(briefs, eq(briefs.id, variantRuns.briefId))
    .innerJoin(brands, eq(brands.id, briefs.brandId))
    .where(and(eq(variantRuns.id, runId), eq(variantRuns.organizationId, actor.organizationId)))
  if (!row) return undefined
  const rows = await db
    .select()
    .from(variants)
    .where(eq(variants.runId, runId))
    .orderBy(asc(variants.position))
  return {
    id: row.run.id,
    brief: {
      id: row.brief.id,
      brandName: row.brandName,
      audience: row.brief.audience,
      angle: row.brief.angle,
      channel: row.brief.channel,
    },
    claimsMode: row.run.claimsMode,
    createdAt: row.run.createdAt,
    state: runState(row.run),
    variants: rows.map(variantView),
  }
}

function runState(run: RunRow): RunState {
  switch (run.state) {
    case 'queued':
    case 'running': {
      const since = (run.startedAt ?? run.createdAt).getTime()
      return { status: run.state, stalled: Date.now() - since > VARIANT_RUN_STALL_MS }
    }
    case 'done':
      return { status: 'done' }
    case 'failed':
      return { status: 'failed', reason: storedReason(run.failureReason) }
  }
}

function variantView(row: VariantRow): VariantView {
  const base = { id: row.id, position: row.position }
  switch (row.state) {
    case 'drafting':
      return { ...base, status: 'drafting' }
    case 'checking':
      return row.fields
        ? { ...base, status: 'checking', round: row.round, fields: row.fields }
        : { ...base, status: 'drafting' }
    case 'done':
    case 'done_with_findings': {
      const stored = row.checkResult as StoredCheck | null
      if (!row.fields || !stored) return { ...base, status: 'failed', reason: 'check_failed' }
      return {
        ...base,
        status: row.state,
        round: row.round,
        fields: row.fields,
        check: {
          ...stored,
          findings: stored.findings.map((finding, index) => ({ ...finding, id: `${row.id}:${index}` })),
        },
        saved: row.adId ? { status: 'saved', adId: row.adId } : { status: 'not_saved' },
      }
    }
    case 'failed':
      return { ...base, status: 'failed', reason: storedReason(row.failureReason) }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Generation

type RunRow = typeof variantRuns.$inferSelect
type VariantRow = typeof variants.$inferSelect
type BriefRow = typeof briefs.$inferSelect
type StoredCheck = Pick<CheckResult, 'verdicts' | 'overallVerdict' | 'coverage' | 'completeness' | 'findings'>

async function generateForRun(run: RunRow): Promise<Result<void, StudioReason>> {
  const [row] = await db
    .select({ brief: briefs, brandName: brands.name })
    .from(briefs)
    .innerJoin(brands, eq(brands.id, briefs.brandId))
    .where(eq(briefs.id, run.briefId))
  if (!row) return err('not_found')
  const { brief, brandName } = row
  // Variants have no image or Destination yet; those are checked once the Marketer adds them to the saved Ad.
  const checkRun = await getCheckRun(
    {
      organizationId: run.organizationId,
      brandId: brief.brandId,
      adVersion: {
        id: `variant-run:${run.id}`,
        channel: brief.channel,
        fields: {},
        imagePath: null,
        destinationUrl: null,
      },
    },
    { destination: 'skip' },
  )
  return generateVariantCopy(
    { brandName, audience: brief.audience, angle: brief.angle, channelLabel: CHANNEL_LABELS[brief.channel] },
    {
      groups: CHANNEL_FIELDS[brief.channel],
      check: checkRun,
      onProgress: (update) => recordProgress(run.id, update),
    },
  )
}

async function recordProgress(runId: string, update: VariantUpdate): Promise<void> {
  const where = and(eq(variants.runId, runId), eq(variants.position, update.position))
  switch (update.status) {
    case 'checking':
      await db
        .update(variants)
        .set({ state: 'checking', round: update.round, fields: update.fields })
        .where(where)
      return
    case 'done':
    case 'done_with_findings':
      await db
        .update(variants)
        .set({
          state: update.status,
          round: update.round,
          fields: update.fields,
          checkResult: storedCheck(update.result),
        })
        .where(where)
      return
    case 'failed':
      await db.update(variants).set({ state: 'failed', failureReason: update.reason }).where(where)
      return
  }
}

function storedCheck(result: CheckResult): StoredCheck {
  const { verdicts, overallVerdict, coverage, completeness, findings } = result
  return { verdicts, overallVerdict, coverage, completeness, findings }
}

/** A failed run leaves no Variant in progress: each unfinished one carries the run's Reason. */
async function failRun(runId: string, reason: StudioReason): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(variantRuns)
      .set({ state: 'failed', failureReason: reason })
      .where(eq(variantRuns.id, runId))
    await tx
      .update(variants)
      .set({ state: 'failed', failureReason: reason })
      .where(and(eq(variants.runId, runId), inArray(variants.state, ['drafting', 'checking'])))
  })
}

// ---------------------------------------------------------------------------------------------------------
// Saving

async function saveVariant(
  actor: Actor,
  brief: BriefRow,
  variant: VariantRow,
): Promise<Result<string, StudioReason>> {
  if (variant.adId) return ok(variant.adId)
  // The step row is the lock: only the first of two concurrent saves creates the Ad.
  const stepKey = `save-variant:${variant.id}`
  const locked = await db
    .insert(workflowSteps)
    .values({ idempotencyKey: stepKey, step: 'save_variant_as_ad', result: null })
    .onConflictDoNothing()
    .returning({ key: workflowSteps.idempotencyKey })
  if (locked.length === 0) return err('variant_not_ready')
  const created = await createAd(
    actor,
    { brandId: brief.brandId, channel: brief.channel, fields: variant.fields ?? {} },
    { origin: 'generated', briefId: brief.id },
  )
  if (!created.ok) {
    await db.delete(workflowSteps).where(eq(workflowSteps.idempotencyKey, stepKey))
    return err(created.reason === 'forbidden_role' ? 'forbidden_role' : 'not_found')
  }
  await db.update(variants).set({ adId: created.value.adId }).where(eq(variants.id, variant.id))
  await db
    .update(workflowSteps)
    .set({ result: created.value })
    .where(eq(workflowSteps.idempotencyKey, stepKey))
  return ok(created.value.adId)
}

// ---------------------------------------------------------------------------------------------------------

const WRITE_ROLES = new Set<Actor['role']>(['marketer', 'admin'])

function canWrite(actor: Actor): boolean {
  return WRITE_ROLES.has(actor.role)
}

function isFinished(state: VariantRow['state']): boolean {
  return state === 'done' || state === 'done_with_findings'
}

/** The Reasons a run or Variant can stop with; the record makes a new AI Reason fail type-checking here. */
const FAILURE_REASONS: Record<AiReason | VariantFailure | 'not_found', true> = {
  ai_not_configured: true,
  ai_auth_failed: true,
  ai_rate_limited: true,
  ai_timeout: true,
  ai_unavailable: true,
  ai_invalid_output: true,
  no_claim_safe_variant: true,
  check_failed: true,
  not_found: true,
}
const STORED_REASONS: ReadonlySet<string> = new Set(Object.keys(FAILURE_REASONS))

/** Reasons are stored as text; anything unexpected reads as a failed Check. */
function storedReason(value: string | null): StudioReason {
  return value && STORED_REASONS.has(value) ? (value as StudioReason) : 'check_failed'
}
