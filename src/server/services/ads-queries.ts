import { and, asc, desc, eq, inArray } from 'drizzle-orm'

import type { CheckerCoverage } from '../compliance'
import type { FindingSpan } from '../compliance/types'
import { db } from '../db/client'
import { adVersions, ads, brands, checks, findings, justifications, user } from '../db/schema'
import {
  allowedActions,
  transition,
  type AdAction,
  type LifecycleActor,
  type LifecycleReason,
} from '../domain/lifecycle'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState, FindingState } from '../domain/states'
import type { CheckCompleteness, CheckVerdict, Layer, Severity, Verdict } from '../domain/verdict'
import { FULL_CHECK_STALL_MS, type AdsReason } from './ads'
import { adTitle, type AdFields, type Channel } from './ads-fields'

/** Reads for the Ads screens (#5). Commands live in ./ads; screens re-read here after each one. */

export type FindingView = {
  id: string
  ruleId: string
  layer: Layer
  severity: Severity
  displaySeverity: Severity
  confidence: number
  span: FindingSpan
  citation: string
  message: string
  state: FindingState
  justification: { status: 'none' } | { status: 'given'; text: string }
}

export type CompletedCheckView = {
  checkId: string
  completedAt: Date
  completeness: CheckCompleteness
  verdicts: Record<Layer, Verdict>
  overallVerdict: CheckVerdict
  coverage: readonly CheckerCoverage[]
  findings: readonly FindingView[]
}

/** The full Check of the current Ad Version. "Outdated" means only an older Ad Version was checked. */
export type FullCheckView =
  | { status: 'not_checked' }
  | { status: 'outdated'; checkedVersionNumber: number }
  | { status: 'queued' | 'running'; checkId: string; since: Date; stalled: boolean }
  | { status: 'failed'; checkId: string; completedAt: Date }
  | ({ status: 'completed' } & CompletedCheckView)

/** What Submit does from here: start the full Check, send to review, or why it can't. */
export type SubmitAvailability =
  | { status: 'starts_check' }
  | { status: 'sends_to_review'; findingsNeedingJustification: readonly string[] }
  | { status: 'denied'; reason: LifecycleReason }

export type AdWorkspace = {
  ad: { id: string; channel: Channel; state: AdState; brandName: string }
  version: {
    id: string
    number: number
    fields: AdFields
    imagePath: string | null
    destinationUrl: string | null
    authorName: string
    createdAt: Date
  }
  actions: readonly AdAction[]
  submit: SubmitAvailability
  canRetryCheck: boolean
  fullCheck: FullCheckView
}

export type AdListItem = {
  id: string
  adVersionId: string
  channel: Channel
  state: AdState
  brandName: string
  title: string
  versionNumber: number
  updatedAt: Date
  overallVerdict: { status: 'not_checked' } | { status: 'checked'; verdict: CheckVerdict }
}

export async function getAdList(actor: Actor): Promise<Result<readonly AdListItem[], AdsReason>> {
  const rows = await db
    .select({ ad: ads, brandName: brands.name, versionId: adVersions.id, fields: adVersions.fields })
    .from(ads)
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .where(eq(ads.organizationId, actor.organizationId))
    .orderBy(desc(ads.updatedAt))
  const verdicts = await getOverallVerdicts(rows.map((row) => row.versionId))
  return ok(
    rows.map((row) => ({
      id: row.ad.id,
      adVersionId: row.versionId,
      channel: row.ad.channel,
      state: row.ad.state,
      brandName: row.brandName,
      title: adTitle(row.fields),
      versionNumber: row.ad.currentVersionNumber,
      updatedAt: row.ad.updatedAt,
      overallVerdict: verdicts.get(row.versionId) ?? { status: 'not_checked' },
    })),
  )
}

export async function getAdWorkspace(actor: Actor, adId: string): Promise<Result<AdWorkspace, AdsReason>> {
  const [row] = await db
    .select({ ad: ads, brandName: brands.name, version: adVersions, authorName: user.name })
    .from(ads)
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .innerJoin(user, eq(user.id, adVersions.authorId))
    .where(and(eq(ads.id, adId), eq(ads.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const { ad, version } = row
  const fullCheck = await getFullCheckView(ad.id, version.id)
  const lifecycleAd = { state: ad.state, authorId: version.authorId }
  const member: LifecycleActor = { kind: 'member', userId: actor.userId, role: actor.role }
  return ok({
    ad: { id: ad.id, channel: ad.channel, state: ad.state, brandName: row.brandName },
    version: {
      id: version.id,
      number: version.versionNumber,
      fields: version.fields,
      imagePath: version.imagePath,
      destinationUrl: version.destinationUrl,
      authorName: row.authorName,
      createdAt: version.createdAt,
    },
    actions: allowedActions(lifecycleAd, member),
    submit: submitAvailability(lifecycleAd, member, fullCheck),
    canRetryCheck: canRetryCheck(actor, ad.state, fullCheck),
    fullCheck,
  })
}

function submitAvailability(
  ad: { state: AdState; authorId: string },
  actor: LifecycleActor,
  fullCheck: FullCheckView,
): SubmitAvailability {
  if (ad.state === 'draft') {
    const started = transition(ad, { type: 'start_check' }, actor)
    return started.ok ? { status: 'starts_check' } : { status: 'denied', reason: started.reason }
  }
  const submitted = transition(ad, { type: 'submit', unjustifiedFindingCount: 0 }, actor)
  if (!submitted.ok) return { status: 'denied', reason: submitted.reason }
  const needing =
    fullCheck.status === 'completed'
      ? fullCheck.findings.filter(
          (finding) =>
            finding.state === 'open' &&
            (finding.displaySeverity === 'S2' || finding.displaySeverity === 'S3'),
        )
      : []
  return { status: 'sends_to_review', findingsNeedingJustification: needing.map((finding) => finding.id) }
}

function canRetryCheck(actor: Actor, state: AdState, fullCheck: FullCheckView): boolean {
  if (actor.role === 'reviewer') return false
  if (state === 'check_incomplete') return true
  if (state !== 'checking') return false
  return fullCheck.status !== 'queued' && fullCheck.status !== 'running' ? true : fullCheck.stalled
}

async function getFullCheckView(adId: string, adVersionId: string): Promise<FullCheckView> {
  const [latest] = await db
    .select()
    .from(checks)
    .where(and(eq(checks.adVersionId, adVersionId), eq(checks.kind, 'full')))
    .orderBy(desc(checks.createdAt))
    .limit(1)
  if (!latest) return outdatedOrNotChecked(adId)
  switch (latest.state) {
    case 'queued':
    case 'running': {
      const since = latest.startedAt ?? latest.createdAt
      return {
        status: latest.state,
        checkId: latest.id,
        since,
        stalled: Date.now() - since.getTime() > FULL_CHECK_STALL_MS,
      }
    }
    case 'failed':
      return { status: 'failed', checkId: latest.id, completedAt: latest.completedAt ?? latest.createdAt }
    case 'completed':
    case 'completed_with_gaps':
      return completedView(latest)
  }
}

async function outdatedOrNotChecked(adId: string): Promise<FullCheckView> {
  const [prior] = await db
    .select({ versionNumber: adVersions.versionNumber })
    .from(checks)
    .innerJoin(adVersions, eq(adVersions.id, checks.adVersionId))
    .where(and(eq(adVersions.adId, adId), eq(checks.kind, 'full'), inArray(checks.state, COMPLETED)))
    .orderBy(desc(adVersions.versionNumber))
    .limit(1)
  return prior ? { status: 'outdated', checkedVersionNumber: prior.versionNumber } : { status: 'not_checked' }
}

const COMPLETED = ['completed', 'completed_with_gaps'] as const

async function completedView(row: typeof checks.$inferSelect): Promise<FullCheckView> {
  const coverage = (row.coverage ?? []) as CheckerCoverage[]
  return {
    status: 'completed',
    checkId: row.id,
    completedAt: row.completedAt ?? row.createdAt,
    completeness: completenessOf(coverage),
    verdicts: {
      regulatory: row.regulatoryVerdict ?? 'compliant_review_pending',
      platform: row.platformVerdict ?? 'compliant_review_pending',
    },
    overallVerdict: row.overallVerdict ?? 'incomplete',
    coverage,
    findings: await getFindingViews(row.id),
  }
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}

const SEVERITY_ORDER: Record<Severity, number> = { S1: 0, S2: 1, S3: 2, S4: 3 }

async function getFindingViews(checkId: string): Promise<FindingView[]> {
  const rows = await db
    .select({ finding: findings, justification: justifications.text })
    .from(findings)
    .leftJoin(justifications, eq(justifications.findingId, findings.id))
    .where(eq(findings.checkId, checkId))
  return rows
    .map(({ finding, justification }) => ({
      id: finding.id,
      ruleId: finding.ruleId,
      layer: finding.layer,
      severity: finding.severity,
      displaySeverity: finding.displaySeverity,
      confidence: finding.confidence,
      span: finding.span as FindingSpan,
      citation: finding.citation,
      message: finding.message,
      state: finding.state,
      justification:
        justification === null
          ? { status: 'none' as const }
          : { status: 'given' as const, text: justification },
    }))
    .sort((a, b) => SEVERITY_ORDER[a.displaySeverity] - SEVERITY_ORDER[b.displaySeverity])
}

async function getOverallVerdicts(adVersionIds: string[]) {
  const verdicts = new Map<string, AdListItem['overallVerdict']>()
  if (adVersionIds.length === 0) return verdicts
  const rows = await db
    .select({ adVersionId: checks.adVersionId, overallVerdict: checks.overallVerdict })
    .from(checks)
    .where(
      and(
        inArray(checks.adVersionId, adVersionIds),
        eq(checks.kind, 'full'),
        inArray(checks.state, COMPLETED),
      ),
    )
    .orderBy(asc(checks.createdAt))
  for (const row of rows) {
    if (row.overallVerdict) verdicts.set(row.adVersionId, { status: 'checked', verdict: row.overallVerdict })
  }
  return verdicts
}
