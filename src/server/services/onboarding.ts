import { and, asc, desc, eq } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import { inviteToOrganization, websiteInput } from '../auth'
import { skippedProfileChecks, type SkippedProfileCheck } from '../compliance'
import { db } from '../db/client'
import {
  adVersions,
  approvedClaims,
  auditLog,
  brands,
  habitEvents,
  invitation,
  member,
  organization,
  productProfiles,
  radarWatches,
  sourceDocuments,
  user,
} from '../db/schema'
import { scanDestination, toCheckDestination, type DestinationScan } from '../destination'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import {
  confirmProductProfile,
  createBrand,
  getProductProfileForCheck,
  updateProductProfile,
  updateProductProfileInput,
  type BrandsReason,
} from './brands'
import {
  AD_TEXT_FIELD,
  checkNewAd,
  getOnboardingCheck,
  HOMEPAGE_FIELD,
  pixelsOnly,
  recheckAdVersion,
  recordFirstFindingSeen,
  type CheckSource,
  type OnboardingCheck,
  type OnboardingFinding,
} from './onboarding-check'
import { emptyPrefill, prefillProfileFrom, type ProfilePrefill } from './onboarding-profile'

export type { CheckSource, OnboardingCheck, OnboardingFinding } from './onboarding-check'
export type { PrefilledFact, ProfilePrefill } from './onboarding-profile'

/**
 * First-run value (#14, #1 stories 1-8): scan the homepage, pre-fill and confirm the Product Profile, then the
 * optional steps. Only an Admin onboards. Progress is the Organization's onboarding audit entries plus the rows
 * each step creates, so a returning Admin resumes where they left off.
 */

export type OnboardingReason =
  | CommonReason
  | AiReason
  | 'destination_unreachable'
  | 'destination_blocked'
  | 'destination_no_text'
  | 'destination_timed_out'
  | 'member_already_exists'
  | 'profile_incomplete'
  | 'no_check_yet'

export type ScanFailureReason = Extract<
  OnboardingReason,
  'destination_unreachable' | 'destination_blocked' | 'destination_no_text' | 'destination_timed_out'
>

/** The optional steps after the Product Profile, and the Profile step itself, each skippable. */
export const ONBOARDING_STEPS = ['profile', 'claims', 'reviewer', 'radar'] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

/** A ready-made GLP-1 ad with the wording Rules target, for trying a Check without a site. */
export const SAMPLE_GLP1_AD =
  `Same active ingredient as Wegovy at a fraction of the price! Our FDA-approved compounded
semaglutide helps you lose 30 lbs in 30 days, 100% guaranteed. Are you struggling with obesity? Start today, no
side effects.`.replace(/\n/g, ' ')

const MAX_WATCH_TOPICS = 10

/** The pre-fill, or an empty one with the AI Reason when the model could not be used. */
export type ProfilePrefillView =
  | { status: 'prefilled'; prefill: ProfilePrefill }
  | { status: 'unavailable'; reason: AiReason; prefill: ProfilePrefill }

export type StepStatus = { status: 'todo' } | { status: 'skipped' } | { status: 'done' }

export type OnboardingView = {
  website: { status: 'unknown' } | { status: 'known'; url: string }
  /** The first Check, or why the homepage could not be checked when nothing was checked yet. */
  scan:
    | { status: 'not_started' }
    | { status: 'failed'; url: string; reason: ScanFailureReason }
    | { status: 'checked'; source: CheckSource; check: OnboardingCheck }
  profile:
    | { status: 'not_needed' }
    | { status: 'needed' | 'skipped'; brandId: string; version: number; skippedChecks: SkippedProfileCheck[] }
    | { status: 'confirmed' }
  /** The Check run again after the Product Profile was confirmed, compared with the first one. */
  recheck:
    | { status: 'none' }
    | {
        status: 'done'
        check: OnboardingCheck
        newlyEnabled: readonly string[]
        newFindings: readonly OnboardingFinding[]
      }
  claims: StepStatus
  reviewer:
    | { status: 'todo' | 'skipped' }
    | { status: 'done'; email: string; invitation: { status: 'pending'; id: string } | { status: 'joined' } }
  radar: { status: 'todo' | 'skipped'; suggestions: readonly string[] } | { status: 'done'; topics: string[] }
  finished: boolean
}

// Queries

export async function getOnboarding(actor: Actor): Promise<Result<OnboardingView, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const progress = await getProgress(actor.organizationId)
  const first = progress.lastCheck ? await getOnboardingCheck(actor, progress.lastCheck.checkId) : undefined
  const recheckId = progress.rechecks.get(first?.id ?? '')
  const recheck = recheckId ? await getOnboardingCheck(actor, recheckId) : undefined
  const brandId = first?.brandId ?? (await getOldestBrandId(actor.organizationId))
  const profile = brandId
    ? await getProfileStep(actor, brandId, progress.skipped)
    : { status: 'not_needed' as const }
  return ok({
    website: await getWebsite(actor.organizationId, progress),
    scan: scanStepFor(progress, first),
    profile,
    recheck: first && recheck ? compareChecks(first, recheck) : { status: 'none' },
    claims: (await hasClaims(actor.organizationId))
      ? { status: 'done' }
      : { status: progress.skipped.has('claims') ? 'skipped' : 'todo' },
    reviewer: await getReviewerStep(actor.organizationId, progress.skipped),
    radar: await getRadarStep(actor, brandId, progress.skipped),
    finished: progress.finished,
  })
}

/**
 * Suggested Product Profile facts read from the text the first Check covered. When AI is unavailable the
 * Reason comes back with an empty pre-fill so the Admin can fill the facts by hand.
 */
export async function getProfilePrefill(actor: Actor): Promise<Result<ProfilePrefillView, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const progress = await getProgress(actor.organizationId)
  if (!progress.lastCheck) return err('no_check_yet')
  const prefill = await prefillProfileFrom(await getCheckedText(actor, progress.lastCheck.checkId))
  return ok(
    prefill.ok
      ? { status: 'prefilled', prefill: prefill.value }
      : { status: 'unavailable', reason: prefill.reason, prefill: emptyPrefill() },
  )
}

// Commands

export const scanHomepageInput = z.object({ url: websiteInput, idempotencyKey: z.string().min(1) })
/** Scan the homepage and check its text. A page that cannot be read returns its Reason; nothing is checked. */
export async function scanHomepage(
  actor: Actor,
  input: z.infer<typeof scanHomepageInput>,
): Promise<Result<{ checkId: string }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const scan = await scanDestination(input.url)
  if (scan.status !== 'fetched' && scan.status !== 'redirected') {
    const reason = scanFailureReason(scan)
    await recordOnboarding(actor, 'onboarding.scan_failed', { url: input.url, reason })
    return err(reason)
  }
  const brandId = await ensureOnboardingBrand(actor)
  const checkId = await checkNewAd({
    actor,
    brandId,
    idempotencyKey: input.idempotencyKey,
    fields: { [HOMEPAGE_FIELD]: scan.text },
    destinationUrl: scan.finalUrl,
    destination: pixelsOnly(toCheckDestination(scan)),
  })
  await afterCheck(actor, checkId, { kind: 'homepage', url: scan.finalUrl })
  return ok({ checkId })
}

export const runSampleCheckInput = z.object({
  text: z.string().trim().min(1).optional(),
  useSampleAd: z.literal(true).optional(),
  idempotencyKey: z.string().min(1),
})
/** The fallback when the homepage can't be read: check pasted ad text, or the sample GLP-1 ad. */
export async function runSampleCheck(
  actor: Actor,
  input: z.infer<typeof runSampleCheckInput>,
): Promise<Result<{ checkId: string }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const text = input.useSampleAd ? SAMPLE_GLP1_AD : input.text
  if (!text) return err('invalid_input')
  const brandId = await ensureOnboardingBrand(actor)
  const checkId = await checkNewAd({
    actor,
    brandId,
    idempotencyKey: input.idempotencyKey,
    fields: { [AD_TEXT_FIELD]: text },
    destination: { status: 'not_provided' },
  })
  await afterCheck(actor, checkId, input.useSampleAd ? { kind: 'sample_ad' } : { kind: 'pasted_ad' })
  return ok({ checkId })
}

export const confirmOnboardingProfileInput = updateProductProfileInput.extend({
  idempotencyKey: z.string().min(1),
})
/**
 * Save the facts the Admin confirmed, confirm the Product Profile and run the first Check again so the
 * checks it skipped now run. Saved facts stay saved when the Profile is still incomplete.
 */
export async function confirmOnboardingProfile(
  actor: Actor,
  input: z.infer<typeof confirmOnboardingProfileInput>,
): Promise<Result<{ checkId: string }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const progress = await getProgress(actor.organizationId)
  if (!progress.lastCheck) return err('no_check_yet')
  const { idempotencyKey, ...profile } = input
  const updated = await updateProductProfile(actor, profile)
  if (!updated.ok) return err(brandReason(updated.reason))
  const confirmed = await confirmProductProfile(actor, {
    brandId: input.brandId,
    expectedVersion: updated.value.version,
  })
  if (!confirmed.ok) return err(brandReason(confirmed.reason))
  const first = await getOnboardingCheck(actor, progress.lastCheck.checkId)
  if (!first) return err('no_check_yet')
  const checkId = await recheckAdVersion(actor, first.adVersionId, idempotencyKey)
  await recordOnboarding(actor, 'onboarding.rechecked', { previousCheckId: first.id }, checkId)
  await recordFirstFindingSeen(actor, checkId)
  return ok({ checkId })
}

export const inviteReviewerInput = z.object({ email: z.email() })
/** A pending invitation with the Reviewer role; the invitee joins at `/sign-up?invitation=<id>`. */
export async function inviteReviewer(
  actor: Actor,
  input: z.infer<typeof inviteReviewerInput>,
): Promise<Result<{ invitationId: string }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const invited = await inviteToOrganization(actor, { email: input.email, role: 'reviewer' })
  if (!invited.ok) return invited
  await db
    .insert(habitEvents)
    .values({ organizationId: actor.organizationId, userId: actor.userId, event: 'reviewer_invited' })
  return invited
}

export const chooseWatchedProductsInput = z.object({
  topics: z.array(z.string().trim().min(1).max(80)).min(1).max(MAX_WATCH_TOPICS),
})
/** Store the products to watch on the Radar; topics already watched are kept once. */
export async function chooseWatchedProducts(
  actor: Actor,
  input: z.infer<typeof chooseWatchedProductsInput>,
): Promise<Result<{ topics: string[] }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const watched = await getWatchedTopics(actor.organizationId)
  const known = new Set(watched.map((topic) => topic.toLowerCase()))
  const added = [...new Set(input.topics)].filter((topic) => !known.has(topic.toLowerCase()))
  if (added.length > 0) {
    await db
      .insert(radarWatches)
      .values(added.map((topic) => ({ organizationId: actor.organizationId, topic })))
  }
  return ok({ topics: [...watched, ...added] })
}

export const skipOnboardingStepInput = z.object({ step: z.enum(ONBOARDING_STEPS) })
export async function skipOnboardingStep(
  actor: Actor,
  input: z.infer<typeof skipOnboardingStepInput>,
): Promise<Result<{ step: OnboardingStep }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  await recordOnboarding(actor, 'onboarding.step_skipped', { step: input.step })
  return ok({ step: input.step })
}

/** The Admin is done with onboarding; skipped steps stay reachable from the onboarding screen. */
export async function finishOnboarding(actor: Actor): Promise<Result<{ finished: true }, OnboardingReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  await recordOnboarding(actor, 'onboarding.finished', {})
  return ok({ finished: true })
}

// Progress

const ONBOARDING_SUBJECT = 'onboarding'

type Progress = {
  lastCheck?: { checkId: string; source: CheckSource }
  lastFailure?: { url: string; reason: ScanFailureReason }
  /** First Check id → the re-check after the Product Profile was confirmed. */
  rechecks: Map<string, string>
  skipped: Set<OnboardingStep>
  finished: boolean
}

const checkedDetails = z.object({
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('homepage'), url: z.string() }),
    z.object({ kind: z.literal('pasted_ad') }),
    z.object({ kind: z.literal('sample_ad') }),
  ]),
})
const failedDetails = z.object({
  url: z.string(),
  reason: z.enum([
    'destination_unreachable',
    'destination_blocked',
    'destination_no_text',
    'destination_timed_out',
  ]),
})
const recheckedDetails = z.object({ previousCheckId: z.string() })
const skippedDetails = z.object({ step: z.enum(ONBOARDING_STEPS) })

/** Replay the Organization's onboarding entries, oldest first; a malformed entry is ignored. */
async function getProgress(organizationId: string): Promise<Progress> {
  const entries = await db
    .select({ action: auditLog.action, subjectId: auditLog.subjectId, details: auditLog.details })
    .from(auditLog)
    .where(and(eq(auditLog.organizationId, organizationId), eq(auditLog.subjectType, ONBOARDING_SUBJECT)))
    .orderBy(asc(auditLog.createdAt))
  const progress: Progress = { rechecks: new Map(), skipped: new Set(), finished: false }
  for (const entry of entries) applyEntry(progress, entry)
  return progress
}

function applyEntry(
  progress: Progress,
  entry: { action: string; subjectId: string; details: unknown },
): void {
  switch (entry.action) {
    case 'onboarding.checked': {
      const details = checkedDetails.safeParse(entry.details)
      if (details.success) progress.lastCheck = { checkId: entry.subjectId, source: details.data.source }
      return
    }
    case 'onboarding.scan_failed': {
      const details = failedDetails.safeParse(entry.details)
      if (details.success) progress.lastFailure = details.data
      return
    }
    case 'onboarding.rechecked': {
      const details = recheckedDetails.safeParse(entry.details)
      if (details.success) progress.rechecks.set(details.data.previousCheckId, entry.subjectId)
      return
    }
    case 'onboarding.step_skipped': {
      const details = skippedDetails.safeParse(entry.details)
      if (details.success) progress.skipped.add(details.data.step)
      return
    }
    case 'onboarding.finished':
      progress.finished = true
      return
  }
}

async function recordOnboarding(
  actor: Actor,
  action: string,
  details: Record<string, unknown>,
  subjectId: string = actor.organizationId,
): Promise<void> {
  await db.insert(auditLog).values({
    organizationId: actor.organizationId,
    actorKind: 'member',
    actorId: actor.userId,
    action,
    subjectType: ONBOARDING_SUBJECT,
    subjectId,
    details,
  })
}

async function afterCheck(actor: Actor, checkId: string, source: CheckSource): Promise<void> {
  await recordOnboarding(actor, 'onboarding.checked', { source }, checkId)
  await recordFirstFindingSeen(actor, checkId)
}

// Steps

function scanStepFor(progress: Progress, first: OnboardingCheck | undefined): OnboardingView['scan'] {
  if (first && progress.lastCheck)
    return { status: 'checked', source: progress.lastCheck.source, check: first }
  if (progress.lastFailure) return { status: 'failed', ...progress.lastFailure }
  return { status: 'not_started' }
}

async function getProfileStep(
  actor: Actor,
  brandId: string,
  skipped: ReadonlySet<OnboardingStep>,
): Promise<OnboardingView['profile']> {
  const [row] = await db
    .select({ version: productProfiles.version, confirmedAt: productProfiles.confirmedAt })
    .from(productProfiles)
    .where(eq(productProfiles.brandId, brandId))
  const profile = await getProductProfileForCheck(actor, { brandId })
  if (!row || !profile.ok) return { status: 'not_needed' }
  if (row.confirmedAt) return { status: 'confirmed' }
  const skippedChecks = skippedProfileChecks(profile.value.facts)
  if (skippedChecks.length === 0 && profile.value.missing.length === 0) return { status: 'not_needed' }
  return {
    status: skipped.has('profile') ? 'skipped' : 'needed',
    brandId,
    version: row.version,
    skippedChecks,
  }
}

/** Checkers that were skipped on the first Check and ran on the re-check, and the Findings they added. */
function compareChecks(first: OnboardingCheck, recheck: OnboardingCheck): OnboardingView['recheck'] {
  const skippedBefore = new Set(
    first.coverage.filter((entry) => entry.status === 'skipped').map((entry) => entry.checkerId),
  )
  const newlyEnabled = recheck.coverage
    .filter((entry) => entry.status === 'ran' && skippedBefore.has(entry.checkerId))
    .map((entry) => entry.checkerId)
  const enabled = new Set(newlyEnabled)
  return {
    status: 'done',
    check: recheck,
    newlyEnabled,
    newFindings: recheck.findings.filter((finding) => enabled.has(finding.checkerId)),
  }
}

async function getReviewerStep(
  organizationId: string,
  skipped: ReadonlySet<OnboardingStep>,
): Promise<OnboardingView['reviewer']> {
  const [joined] = await db
    .select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), eq(member.role, 'reviewer')))
    .limit(1)
  if (joined) return { status: 'done', email: joined.email, invitation: { status: 'joined' } }
  const [pending] = await db
    .select({ id: invitation.id, email: invitation.email })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        eq(invitation.role, 'reviewer'),
        eq(invitation.status, 'pending'),
      ),
    )
    .orderBy(desc(invitation.createdAt))
    .limit(1)
  if (pending)
    return { status: 'done', email: pending.email, invitation: { status: 'pending', id: pending.id } }
  return { status: skipped.has('reviewer') ? 'skipped' : 'todo' }
}

async function getRadarStep(
  actor: Actor,
  brandId: string | undefined,
  skipped: ReadonlySet<OnboardingStep>,
): Promise<OnboardingView['radar']> {
  const topics = await getWatchedTopics(actor.organizationId)
  if (topics.length > 0) return { status: 'done', topics }
  return {
    status: skipped.has('radar') ? 'skipped' : 'todo',
    suggestions: await suggestTopics(actor, brandId),
  }
}

/** Watch suggestions from the Product Profile: the active ingredient and the related brand-name drug. */
async function suggestTopics(actor: Actor, brandId: string | undefined): Promise<string[]> {
  if (!brandId) return []
  const profile = await getProductProfileForCheck(actor, { brandId })
  if (!profile.ok) return []
  const { activeIngredient, relatedBrandNameDrug, compounded } = profile.value.facts
  const suggestions = [
    activeIngredient,
    relatedBrandNameDrug,
    compounded && activeIngredient ? `compounded ${activeIngredient}` : undefined,
  ]
  return suggestions.filter((topic): topic is string => Boolean(topic))
}

async function getWatchedTopics(organizationId: string): Promise<string[]> {
  const rows = await db
    .select({ topic: radarWatches.topic })
    .from(radarWatches)
    .where(eq(radarWatches.organizationId, organizationId))
    .orderBy(asc(radarWatches.createdAt))
  return rows.map((row) => row.topic)
}

async function hasClaims(organizationId: string): Promise<boolean> {
  const [claims, documents] = await Promise.all([
    db
      .select({ id: approvedClaims.id })
      .from(approvedClaims)
      .where(eq(approvedClaims.organizationId, organizationId))
      .limit(1),
    db
      .select({ id: sourceDocuments.id })
      .from(sourceDocuments)
      .where(eq(sourceDocuments.organizationId, organizationId))
      .limit(1),
  ])
  return claims.length > 0 || documents.length > 0
}

// Internals

const organizationMetadata = z.object({ website: z.string() })

/** The website the last scan tried, else the one entered at sign-up (kept on the Organization). */
async function getWebsite(organizationId: string, progress: Progress): Promise<OnboardingView['website']> {
  const source = progress.lastCheck?.source
  if (source?.kind === 'homepage') return { status: 'known', url: source.url }
  if (progress.lastFailure) return { status: 'known', url: progress.lastFailure.url }
  const [row] = await db
    .select({ metadata: organization.metadata })
    .from(organization)
    .where(eq(organization.id, organizationId))
  const metadata = organizationMetadata.safeParse(parseJson(row?.metadata))
  return metadata.success ? { status: 'known', url: metadata.data.website } : { status: 'unknown' }
}

function parseJson(text: string | null | undefined): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** The Brand onboarding checks against: the Organization's first Brand, or a new one named after it. */
async function ensureOnboardingBrand(actor: Actor): Promise<string> {
  const existing = await getOldestBrandId(actor.organizationId)
  if (existing) return existing
  const created = await createBrand(actor, { name: actor.organizationName.slice(0, 80) })
  if (!created.ok) throw new Error(`ensureOnboardingBrand: ${created.reason}`)
  return created.value.brandId
}

async function getOldestBrandId(organizationId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: brands.id })
    .from(brands)
    .where(eq(brands.organizationId, organizationId))
    .orderBy(asc(brands.createdAt))
    .limit(1)
  return row?.id
}

/** The text the first Check covered: the homepage text or the ad text. */
async function getCheckedText(actor: Actor, checkId: string): Promise<string> {
  const check = await getOnboardingCheck(actor, checkId)
  if (!check) return ''
  const [row] = await db
    .select({ fields: adVersions.fields })
    .from(adVersions)
    .where(eq(adVersions.id, check.adVersionId))
  return Object.values(row?.fields ?? {}).join('\n\n')
}

function scanFailureReason(
  scan: Exclude<DestinationScan, { status: 'fetched' | 'redirected' }>,
): ScanFailureReason {
  switch (scan.status) {
    case 'unreachable':
      return 'destination_unreachable'
    case 'blocked':
      return 'destination_blocked'
    case 'no_text':
      return 'destination_no_text'
    case 'timed_out':
      return 'destination_timed_out'
  }
}

/** Every Brands Reason is an onboarding Reason except a taken name, which a first Brand cannot hit. */
function brandReason(reason: BrandsReason): OnboardingReason {
  if (reason === 'brand_name_taken') throw new Error('onboarding: unexpected brand_name_taken')
  return reason
}
