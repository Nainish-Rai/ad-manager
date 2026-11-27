import { and, eq, inArray } from 'drizzle-orm'

import {
  check,
  type CheckInput,
  type CheckResult,
  type CheckerCoverage,
  type EngineFinding,
} from '../compliance'
import { checkers as registeredCheckers } from '../compliance/checkers'
import { db } from '../db/client'
import { ads, adVersions, checks, findings, habitEvents, precedents, rules } from '../db/schema'
import { scanDestination, toCheckDestination } from '../destination'
import { transition } from '../domain/lifecycle'
import type { Actor } from '../domain/roles'
import type { AdState } from '../domain/states'
import type { CheckCompleteness, CheckVerdict, Layer, Severity, Verdict } from '../domain/verdict'
import { checkModel, getCheckRuleSet } from '../rules'
import { getProductProfileForCheck } from './brands'

/**
 * Running and reading onboarding Checks. A homepage scan is checked as one Ad Version whose only copy is the
 * page text; a pasted or sample ad is one whose copy is that text. Both are real Ads, Checks and Findings, so
 * the Findings screen (#5) can show them later.
 */

/** The field the homepage text is stored and checked in. */
export const HOMEPAGE_FIELD = 'homepage_text'
/** The field a pasted or sample ad's text is stored and checked in. */
export const AD_TEXT_FIELD = 'primary_text'

/** Onboarding Checks are text only: no image, and the homepage text is the copy itself. */
const TEXT_ONLY_EXCLUDED = new Set(['destination-page-text', 'image_text', 'image_before_after'])
/** A pasted ad has no Destination either. */
const AD_TEXT_EXCLUDED = new Set([...TEXT_ONLY_EXCLUDED, 'destination-pixels'])

export type CheckSource = { kind: 'homepage'; url: string } | { kind: 'pasted_ad' } | { kind: 'sample_ad' }

export type OnboardingFinding = {
  id: string
  checkerId: string
  ruleTitle: string
  layer: Layer
  severity: Severity
  confidence: number
  /** The wording the Finding points at; empty when it is about something missing. */
  quote: string
  message: string
  citation: string
  precedents: readonly OnboardingPrecedent[]
}

export type OnboardingPrecedent = {
  kind: 'warning_letter' | 'untitled_letter' | 'ftc_action'
  company: string
  issuedOn: string
  url: string
  quotedText: string
}

export type OnboardingCheck = {
  id: string
  adVersionId: string
  brandId: string
  checkedAt: Date
  verdicts: Record<Layer, Verdict>
  overallVerdict: CheckVerdict
  completeness: CheckCompleteness
  coverage: readonly CheckerCoverage[]
  findings: readonly OnboardingFinding[]
}

type NewCheck = {
  actor: Actor
  brandId: string
  idempotencyKey: string
  fields: Record<string, string>
  destinationUrl?: string
  destination: CheckInput['destination']
}

/** Create the Ad and its first Ad Version, run the Check on it and store the result. Returns the Check id. */
export async function checkNewAd(input: NewCheck): Promise<string> {
  const existing = await getCheckIdByKey(input.idempotencyKey)
  if (existing) return existing
  const adVersionId = await insertAd(input)
  return runAndStore({ ...input, adVersionId })
}

/**
 * Run the Check again on an onboarding Ad Version, with today's Product Profile. A homepage Ad Version's
 * Destination is scanned again for its pixels; its text is the stored snapshot.
 */
export async function recheckAdVersion(actor: Actor, adVersionId: string, idempotencyKey: string) {
  const existing = await getCheckIdByKey(idempotencyKey)
  if (existing) return existing
  const [row] = await db
    .select({ version: adVersions, brandId: ads.brandId })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(eq(adVersions.id, adVersionId))
  if (!row) throw new Error(`recheckAdVersion: no Ad Version ${adVersionId}`)
  const { version, brandId } = row
  return runAndStore({
    actor,
    brandId,
    idempotencyKey,
    adVersionId,
    fields: version.fields,
    destination: version.destinationUrl
      ? pixelsOnly(toCheckDestination(await scanDestination(version.destinationUrl)))
      : { status: 'not_provided' },
  })
}

/** A homepage's text is checked as copy, so its Destination only contributes pixels. */
export function pixelsOnly(destination: CheckInput['destination']): CheckInput['destination'] {
  return destination.status === 'scanned'
    ? { status: 'no_text', url: destination.url, pixels: destination.pixels }
    : destination
}

export async function getOnboardingCheck(checkId: string): Promise<OnboardingCheck | undefined> {
  const [row] = await db
    .select({ check: checks, brandId: ads.brandId })
    .from(checks)
    .innerJoin(adVersions, eq(adVersions.id, checks.adVersionId))
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(eq(checks.id, checkId))
  if (!row) return undefined
  const { check: stored, brandId } = row
  const coverage = (stored.coverage ?? []) as CheckerCoverage[]
  return {
    id: stored.id,
    adVersionId: stored.adVersionId,
    brandId,
    checkedAt: stored.completedAt ?? stored.createdAt,
    verdicts: {
      regulatory: stored.regulatoryVerdict ?? 'compliant_review_pending',
      platform: stored.platformVerdict ?? 'compliant_review_pending',
    },
    overallVerdict: stored.overallVerdict ?? 'incomplete',
    completeness: completenessOf(coverage),
    coverage,
    findings: await getFindings(checkId),
  }
}

/** Record `first_finding_seen` once per person, the first time a Check they ran shows them a Finding. */
export async function recordFirstFindingSeen(actor: Actor, checkId: string): Promise<void> {
  const [found] = await db
    .select({ id: findings.id })
    .from(findings)
    .where(eq(findings.checkId, checkId))
    .limit(1)
  if (!found) return
  const [seen] = await db
    .select({ id: habitEvents.id })
    .from(habitEvents)
    .where(and(eq(habitEvents.userId, actor.userId), eq(habitEvents.event, 'first_finding_seen')))
    .limit(1)
  if (seen) return
  await db
    .insert(habitEvents)
    .values({ organizationId: actor.organizationId, userId: actor.userId, event: 'first_finding_seen' })
}

// Internals

async function getCheckIdByKey(idempotencyKey: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: checks.id })
    .from(checks)
    .where(eq(checks.idempotencyKey, idempotencyKey))
  return row?.id
}

async function insertAd(input: NewCheck): Promise<string> {
  return db.transaction(async (tx) => {
    const [ad] = await tx
      .insert(ads)
      .values({
        organizationId: input.actor.organizationId,
        brandId: input.brandId,
        channel: 'meta',
        createdById: input.actor.userId,
      })
      .returning({ id: ads.id })
    if (!ad) throw new Error('checkNewAd: Ad insert returned no row')
    const [version] = await tx
      .insert(adVersions)
      .values({
        organizationId: input.actor.organizationId,
        adId: ad.id,
        versionNumber: 1,
        origin: 'manual',
        fields: input.fields,
        destinationUrl: input.destinationUrl,
        authorId: input.actor.userId,
      })
      .returning({ id: adVersions.id })
    if (!version) throw new Error('checkNewAd: Ad Version insert returned no row')
    return version.id
  })
}

type StoredCheckInput = Omit<NewCheck, 'destinationUrl'> & { adVersionId: string }

async function runAndStore(input: StoredCheckInput): Promise<string> {
  const startedAt = new Date()
  const result = await runCheck(input)
  return storeCheck(input, result, startedAt)
}

async function runCheck(input: StoredCheckInput): Promise<CheckResult> {
  const [ruleSet, profile] = await Promise.all([
    getCheckRuleSet(input.actor.organizationId),
    getProductProfileForCheck(input.actor, { brandId: input.brandId }),
  ])
  if (!profile.ok) throw new Error(`onboarding Check: no Product Profile for Brand ${input.brandId}`)
  const excluded = input.fields[HOMEPAGE_FIELD] !== undefined ? TEXT_ONLY_EXCLUDED : AD_TEXT_EXCLUDED
  return check(
    {
      adVersion: {
        id: input.adVersionId,
        channel: 'meta',
        fields: input.fields,
        imageText: { status: 'none' },
      },
      destination: input.destination,
      productProfile: { facts: profile.value.facts, missing: profile.value.missing },
      ...ruleSet,
    },
    { model: checkModel, checkers: registeredCheckers.filter((checker) => !excluded.has(checker.id)) },
  )
}

async function storeCheck(input: StoredCheckInput, result: CheckResult, startedAt: Date): Promise<string> {
  const { actor } = input
  const judge = result.provenance.judge
  return db.transaction(async (tx) => {
    const [stored] = await tx
      .insert(checks)
      .values({
        organizationId: actor.organizationId,
        adVersionId: input.adVersionId,
        kind: 'full',
        state: result.completeness === 'complete' ? 'completed' : 'completed_with_gaps',
        regulatoryVerdict: result.verdicts.regulatory,
        platformVerdict: result.verdicts.platform,
        overallVerdict: result.overallVerdict,
        coverage: [...result.coverage],
        rulePackVersions: result.provenance.rulePackVersions as Record<string, number>,
        model: judge.status === 'called' ? judge.model : null,
        promptHash: judge.status === 'called' ? judge.promptHash : null,
        idempotencyKey: input.idempotencyKey,
        startedAt,
        completedAt: new Date(),
      })
      .returning({ id: checks.id })
    if (!stored) throw new Error('onboarding Check: insert returned no row')
    if (result.findings.length > 0) {
      await tx
        .insert(findings)
        .values(result.findings.map((finding) => findingRow(input, stored.id, finding)))
    }
    await tx
      .update(ads)
      .set({ state: adStateFor(result.overallVerdict) })
      .where(eq(ads.id, (await adIdOf(tx, input.adVersionId)) ?? ''))
    return stored.id
  })
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function adIdOf(tx: Tx, adVersionId: string): Promise<string | undefined> {
  const [row] = await tx
    .select({ adId: adVersions.adId })
    .from(adVersions)
    .where(eq(adVersions.id, adVersionId))
  return row?.adId
}

/** The Ad's state after a completed Check, through the lifecycle table. */
function adStateFor(verdict: CheckVerdict): AdState {
  const moved = transition(
    { state: 'checking', authorId: '' },
    { type: 'check_completed', verdict },
    { kind: 'system' },
  )
  if (!moved.ok) throw new Error(`onboarding Check: lifecycle refused check_completed (${moved.reason})`)
  return moved.value
}

function findingRow(input: StoredCheckInput, checkId: string, finding: EngineFinding) {
  return {
    organizationId: input.actor.organizationId,
    checkId,
    adVersionId: input.adVersionId,
    ruleId: finding.ruleId,
    layer: finding.layer,
    severity: finding.severity,
    displaySeverity: finding.displaySeverity,
    confidence: finding.confidence,
    span: { ...finding.span, checkerId: finding.checkerId },
    citation: finding.citation,
    message: finding.message,
  }
}

async function getFindings(checkId: string): Promise<OnboardingFinding[]> {
  const rows = await db.select().from(findings).where(eq(findings.checkId, checkId))
  const ruleIds = [...new Set(rows.map((row) => row.ruleId))]
  const [ruleRows, precedentRows] = ruleIds.length
    ? await Promise.all([
        db.select({ id: rules.id, title: rules.title }).from(rules).where(inArray(rules.id, ruleIds)),
        db.select().from(precedents).where(inArray(precedents.ruleId, ruleIds)),
      ])
    : [[], []]
  return rows.map((row) => ({
    id: row.id,
    checkerId: typeof row.span.checkerId === 'string' ? row.span.checkerId : '',
    ruleTitle: ruleRows.find((rule) => rule.id === row.ruleId)?.title ?? row.message,
    layer: row.layer,
    severity: row.displaySeverity,
    confidence: row.confidence,
    quote: typeof row.span.text === 'string' ? row.span.text : '',
    message: row.message,
    citation: row.citation,
    precedents: precedentRows
      .filter((precedent) => precedent.ruleId === row.ruleId)
      .map(({ kind, company, issuedOn, url, quotedText }) => ({ kind, company, issuedOn, url, quotedText })),
  }))
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}
