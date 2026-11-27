import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'

import type { CheckerCoverage } from '../compliance'
import type { FindingSpan } from '../compliance/types'
import { db } from '../db/client'
import { adVersions, ads, brands, checks, findings, justifications, reviews, user } from '../db/schema'
import { allowedActions, transition, type LifecycleActor, type LifecycleReason } from '../domain/lifecycle'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState, ReviewState } from '../domain/states'
import type { CheckCompleteness, CheckVerdict, Layer, Severity, Verdict } from '../domain/verdict'
import { adTitle, type AdFields, type Channel } from './ads-fields'
import type { FindingView } from './ads-queries'
import type { ReviewsReason } from './reviews'

/** Reads for the review queue, the review screen and each Ad's Review outcomes (#11). */

const SEVERITY_ORDER: Record<Severity, number> = { S1: 0, S2: 1, S3: 2, S4: 3 }
const COMPLETED = ['completed', 'completed_with_gaps'] as const
/** Findings that still speak to the Ad Version; dismissed and superseded ones no longer do. */
const LIVE_FINDING_STATES = ['open', 'justified'] as const
const DESTINATION_CHECKER_IDS = ['destination-page-text', 'destination-pixels']

/** Who may read the queue and review screens. Only a Reviewer can decide; an Admin reads along. */
function canReadReviews(actor: Actor): boolean {
  return actor.role === 'reviewer' || actor.role === 'admin'
}

// ---------------------------------------------------------------------------------------------------------
// Queue

/** The worst live Finding of the Ad Version's full Check, which orders the queue. */
export type QueueRisk =
  | { status: 'not_checked' }
  | { status: 'no_findings' }
  | { status: 'findings'; worst: Severity; count: number }

export type ReviewQueueItem = {
  adId: string
  adVersionId: string
  title: string
  brandName: string
  channel: Channel
  versionNumber: number
  authorName: string
  /** The Reviewer wrote this Ad Version, so another Reviewer has to decide (author_cannot_review). */
  authoredByYou: boolean
  waitingSince: Date
  risk: QueueRisk
}

/** Ad Versions In review, riskiest first (S1 → S4 → no Findings), then longest waiting. */
export async function getReviewQueue(
  actor: Actor,
): Promise<Result<readonly ReviewQueueItem[], ReviewsReason>> {
  if (!canReadReviews(actor)) return err('forbidden_role')
  const rows = await db
    .select({ ad: ads, version: adVersions, brandName: brands.name, authorName: user.name })
    .from(ads)
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .innerJoin(user, eq(user.id, adVersions.authorId))
    .where(and(eq(ads.organizationId, actor.organizationId), eq(ads.state, 'in_review')))
  const risks = await getRisks(rows.map((row) => row.version.id))
  return ok(
    rows
      .map((row) => ({
        adId: row.ad.id,
        adVersionId: row.version.id,
        title: adTitle(row.version.fields),
        brandName: row.brandName,
        channel: row.ad.channel,
        versionNumber: row.version.versionNumber,
        authorName: row.authorName,
        authoredByYou: row.version.authorId === actor.userId,
        waitingSince: row.ad.updatedAt,
        risk: risks.get(row.version.id) ?? { status: 'not_checked' as const },
      }))
      .sort(
        (a, b) => riskRank(a.risk) - riskRank(b.risk) || a.waitingSince.getTime() - b.waitingSince.getTime(),
      ),
  )
}

function riskRank(risk: QueueRisk): number {
  switch (risk.status) {
    case 'findings':
      return SEVERITY_ORDER[risk.worst]
    case 'no_findings':
      return 4
    case 'not_checked':
      return 5
  }
}

async function getRisks(adVersionIds: string[]): Promise<Map<string, QueueRisk>> {
  const risks = new Map<string, QueueRisk>()
  if (adVersionIds.length === 0) return risks
  const latest = await getLatestCompletedChecks(adVersionIds)
  for (const [adVersionId] of latest) risks.set(adVersionId, { status: 'no_findings' })
  const checkIds = [...latest.values()].map((row) => row.id)
  if (checkIds.length === 0) return risks
  const rows = await db
    .select({ adVersionId: findings.adVersionId, severity: findings.displaySeverity })
    .from(findings)
    .where(and(inArray(findings.checkId, checkIds), inArray(findings.state, LIVE_FINDING_STATES)))
  for (const row of rows) {
    const current = risks.get(row.adVersionId)
    if (current?.status !== 'findings') {
      risks.set(row.adVersionId, { status: 'findings', worst: row.severity, count: 1 })
      continue
    }
    const worst = SEVERITY_ORDER[row.severity] < SEVERITY_ORDER[current.worst] ? row.severity : current.worst
    risks.set(row.adVersionId, { status: 'findings', worst, count: current.count + 1 })
  }
  return risks
}

/** The newest completed full Check per Ad Version. */
async function getLatestCompletedChecks(adVersionIds: string[]) {
  const rows = await db
    .select()
    .from(checks)
    .where(
      and(
        inArray(checks.adVersionId, adVersionIds),
        eq(checks.kind, 'full'),
        inArray(checks.state, COMPLETED),
      ),
    )
    .orderBy(asc(checks.createdAt))
  const latest = new Map<string, typeof checks.$inferSelect>()
  for (const row of rows) latest.set(row.adVersionId, row)
  return latest
}

// ---------------------------------------------------------------------------------------------------------
// Review screen

export type ReviewSnapshot = {
  number: number
  fields: AdFields
  imagePath: string | null
  destinationUrl: string | null
}

/** Whether the Ad Version on screen is still the one to decide on. */
export type ReviewCurrency =
  | { status: 'current' }
  | { status: 'superseded'; currentAdVersionId: string; currentNumber: number; currentState: AdState }

export type ReviewCheck =
  | { status: 'not_checked' }
  | {
      status: 'completed'
      checkId: string
      completedAt: Date
      completeness: CheckCompleteness
      verdicts: Record<Layer, Verdict>
      overallVerdict: CheckVerdict
      coverage: readonly CheckerCoverage[]
      findings: readonly FindingView[]
    }

/** What the Check said about the Destination: its checkers' coverage and the Findings on the page. */
export type ReviewDestination =
  | { status: 'none' }
  | {
      status: 'checked'
      url: string
      coverage: readonly CheckerCoverage[]
      findings: readonly FindingView[]
    }
  | { status: 'not_checked'; url: string }

/** The Review controls: which decisions this Reviewer can make, or why none. */
export type ReviewDecision =
  | { status: 'open'; actions: readonly ('approve' | 'request_changes' | 'reject')[] }
  | { status: 'denied'; reason: LifecycleReason }

export type ReviewOutcome = {
  reviewId: string
  adVersionId: string
  versionNumber: number
  state: Exclude<ReviewState, 'pending' | 'void'>
  reviewerName: string
  comment: { status: 'none' } | { status: 'given'; text: string }
  signature: { status: 'unsigned' } | { status: 'signed'; meaning: string; signedAt: Date }
  decidedAt: Date
}

export type ReviewWorkspace = {
  ad: { id: string; channel: Channel; state: AdState; brandName: string }
  version: ReviewSnapshot & { id: string; authorName: string; createdAt: Date; title: string }
  previous: { status: 'first_version' } | ({ status: 'found' } & ReviewSnapshot)
  currency: ReviewCurrency
  check: ReviewCheck
  destination: ReviewDestination
  decision: ReviewDecision
  outcomes: readonly ReviewOutcome[]
}

const REVIEW_ACTIONS = ['approve', 'request_changes', 'reject'] as const

export async function getReviewWorkspace(
  actor: Actor,
  adVersionId: string,
): Promise<Result<ReviewWorkspace, ReviewsReason>> {
  if (!canReadReviews(actor)) return err('forbidden_role')
  const [row] = await db
    .select({ ad: ads, version: adVersions, brandName: brands.name, authorName: user.name })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(user, eq(user.id, adVersions.authorId))
    .where(and(eq(adVersions.id, adVersionId), eq(ads.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const { ad, version } = row
  const [currency, previous, check, outcomes] = await Promise.all([
    getCurrency(ad, version.versionNumber),
    getPrevious(ad.id, version.versionNumber),
    getReviewCheck(version.id),
    getOutcomes(ad.id),
  ])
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
      title: adTitle(version.fields),
    },
    previous,
    currency,
    check,
    destination: destinationOf(version.destinationUrl, check),
    decision: decisionFor(actor, ad.state, version.authorId, currency),
    outcomes,
  })
}

function decisionFor(
  actor: Actor,
  state: AdState,
  authorId: string,
  currency: ReviewCurrency,
): ReviewDecision {
  if (currency.status === 'superseded') return { status: 'denied', reason: 'not_in_review' }
  const lifecycle = { state, authorId }
  const member: LifecycleActor = { kind: 'member', userId: actor.userId, role: actor.role }
  const actions = allowedActions(lifecycle, member).filter(
    (action): action is (typeof REVIEW_ACTIONS)[number] =>
      (REVIEW_ACTIONS as readonly string[]).includes(action),
  )
  if (actions.length > 0) return { status: 'open', actions }
  const denied = transition(lifecycle, { type: 'approve' }, member)
  return { status: 'denied', reason: denied.ok ? 'invalid_transition' : denied.reason }
}

async function getCurrency(ad: typeof ads.$inferSelect, versionNumber: number): Promise<ReviewCurrency> {
  if (ad.currentVersionNumber === versionNumber) return { status: 'current' }
  const [current] = await db
    .select({ id: adVersions.id })
    .from(adVersions)
    .where(and(eq(adVersions.adId, ad.id), eq(adVersions.versionNumber, ad.currentVersionNumber)))
  if (!current) return { status: 'current' }
  return {
    status: 'superseded',
    currentAdVersionId: current.id,
    currentNumber: ad.currentVersionNumber,
    currentState: ad.state,
  }
}

async function getPrevious(adId: string, versionNumber: number): Promise<ReviewWorkspace['previous']> {
  if (versionNumber <= 1) return { status: 'first_version' }
  const [prior] = await db
    .select()
    .from(adVersions)
    .where(and(eq(adVersions.adId, adId), eq(adVersions.versionNumber, versionNumber - 1)))
  if (!prior) return { status: 'first_version' }
  return {
    status: 'found',
    number: prior.versionNumber,
    fields: prior.fields,
    imagePath: prior.imagePath,
    destinationUrl: prior.destinationUrl,
  }
}

async function getReviewCheck(adVersionId: string): Promise<ReviewCheck> {
  const latest = (await getLatestCompletedChecks([adVersionId])).get(adVersionId)
  if (!latest) return { status: 'not_checked' }
  const coverage = (latest.coverage ?? []) as CheckerCoverage[]
  return {
    status: 'completed',
    checkId: latest.id,
    completedAt: latest.completedAt ?? latest.createdAt,
    completeness: completenessOf(coverage),
    verdicts: {
      regulatory: latest.regulatoryVerdict ?? 'compliant_review_pending',
      platform: latest.platformVerdict ?? 'compliant_review_pending',
    },
    overallVerdict: latest.overallVerdict ?? 'incomplete',
    coverage,
    findings: await getFindingViews(latest.id),
  }
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}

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

function destinationOf(url: string | null, check: ReviewCheck): ReviewDestination {
  if (!url) return { status: 'none' }
  if (check.status !== 'completed') return { status: 'not_checked', url }
  return {
    status: 'checked',
    url,
    coverage: check.coverage.filter((entry) => DESTINATION_CHECKER_IDS.includes(entry.checkerId)),
    findings: check.findings.filter((finding) => finding.span.source === 'destination'),
  }
}

// ---------------------------------------------------------------------------------------------------------
// Outcomes

/** Every decided Review on the Ad's Ad Versions, newest first. The Marketer sees these on the Ad. */
export async function getAdReviewOutcomes(
  actor: Actor,
  adId: string,
): Promise<Result<readonly ReviewOutcome[], ReviewsReason>> {
  const [ad] = await db
    .select({ id: ads.id })
    .from(ads)
    .where(and(eq(ads.id, adId), eq(ads.organizationId, actor.organizationId)))
  if (!ad) return err('not_found')
  return ok(await getOutcomes(adId))
}

const reviewer = alias(user, 'reviewer')

async function getOutcomes(adId: string): Promise<ReviewOutcome[]> {
  const rows = await db
    .select({ review: reviews, versionNumber: adVersions.versionNumber, reviewerName: reviewer.name })
    .from(reviews)
    .innerJoin(adVersions, eq(adVersions.id, reviews.adVersionId))
    .innerJoin(reviewer, eq(reviewer.id, reviews.reviewerId))
    .where(
      and(eq(adVersions.adId, adId), inArray(reviews.state, ['approved', 'changes_requested', 'rejected'])),
    )
    .orderBy(desc(reviews.createdAt))
  return rows.flatMap(({ review, versionNumber, reviewerName }) => {
    const state = review.state
    if (state === 'pending' || state === 'void') return []
    return [
      {
        reviewId: review.id,
        adVersionId: review.adVersionId,
        versionNumber,
        state,
        reviewerName,
        comment: review.comment ? { status: 'given', text: review.comment } : { status: 'none' },
        signature:
          review.signatureMeaning && review.signedAt
            ? { status: 'signed', meaning: review.signatureMeaning, signedAt: review.signedAt }
            : { status: 'unsigned' },
        decidedAt: review.signedAt ?? review.createdAt,
      } satisfies ReviewOutcome,
    ]
  })
}
