import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import type { CheckerCoverage } from '../compliance'
import { db } from '../db/client'
import { adVersions, ads, checks, dismissals, findings, user } from '../db/schema'
import type { LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState } from '../domain/states'
import {
  LAYERS,
  checkVerdictFor,
  verdictForSeverities,
  worseVerdict,
  type CheckCompleteness,
  type CheckVerdict,
  type Layer,
  type Verdict,
} from '../domain/verdict'
import { auditActorOf, recordAuditEntry } from './audit'
import { writeDismissalExample } from './findings-eval'
import { MAX_DISMISSAL_REASON_LENGTH } from './findings-limits'

/** Owned by #15: Dismissals. */

export type FindingsReason = CommonReason | LifecycleReason | 'missing_dismissal_reason' | 'already_dismissed'

export { MAX_DISMISSAL_REASON_LENGTH } from './findings-limits'

/** Findings that still count toward the Verdict. Dismissed, resolved and superseded ones don't. */
const LIVE_FINDING_STATES = ['open', 'justified'] as const
const COMPLETED = ['completed', 'completed_with_gaps'] as const

/**
 * S1 Findings can be dismissed only as wrong, never accepted as risk. The Verdict per Layer is recomputed from
 * the same Check without the Finding (not re-run: a fresh run would bring the wrong Finding back), and an Ad
 * waiting on that Verdict moves with it, so dismissing the only S1 unblocks it.
 */
export const dismissFindingInput = z.object({
  findingId: z.string(),
  expectedAdVersionId: z.string(),
  reason: z.string().trim().max(MAX_DISMISSAL_REASON_LENGTH),
})
export async function dismissFinding(
  actor: Actor,
  input: z.infer<typeof dismissFindingInput>,
): Promise<Result<{ dismissalId: string }, FindingsReason>> {
  const target = await getDismissible(actor, input.findingId, input.expectedAdVersionId)
  if (!target.ok) return target
  if (!input.reason) return err('missing_dismissal_reason')
  const dismissed = await recordDismissal(actor, target.value, input.reason)
  if (!dismissed.ok) return dismissed
  await writeDismissalExample({
    ...target.value,
    dismissalId: dismissed.value.dismissalId,
    reason: input.reason,
  })
  return dismissed
}

/** Whether the Dismiss action shows on the review screen, so it never offers what the service would deny. */
export type DismissalAccess = { status: 'open' } | { status: 'denied'; reason: FindingsReason }

export type DismissalView = { reviewerName: string; reason: string; dismissedAt: Date }

export type FindingDismissals = {
  access: DismissalAccess
  /** Dismissals of this Ad Version's Findings, keyed by Finding id. */
  byFinding: Readonly<Record<string, DismissalView>>
}

/** Who may dismiss on this Ad Version now, and every Dismissal already made on it. */
export async function getFindingDismissals(
  actor: Actor,
  adVersionId: string,
): Promise<Result<FindingDismissals, FindingsReason>> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(adVersions.id, adVersionId), eq(ads.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const allowed = dismissalAllowed(actor, row.ad, row.version)
  const rows = await db
    .select({
      findingId: dismissals.findingId,
      reason: dismissals.reason,
      at: dismissals.createdAt,
      name: user.name,
    })
    .from(dismissals)
    .innerJoin(findings, eq(findings.id, dismissals.findingId))
    .innerJoin(user, eq(user.id, dismissals.reviewerId))
    .where(and(eq(findings.adVersionId, adVersionId), eq(dismissals.organizationId, actor.organizationId)))
  return ok({
    access: allowed.ok ? { status: 'open' } : { status: 'denied', reason: allowed.reason },
    byFinding: Object.fromEntries(
      rows.map((dismissal) => [
        dismissal.findingId,
        { reviewerName: dismissal.name, reason: dismissal.reason, dismissedAt: dismissal.at },
      ]),
    ),
  })
}

// ---------------------------------------------------------------------------------------------------------
// Who may dismiss, and which Finding

type AdRow = typeof ads.$inferSelect
type AdVersionRow = typeof adVersions.$inferSelect
type FindingRow = typeof findings.$inferSelect
type CheckRow = typeof checks.$inferSelect

export type Dismissible = { finding: FindingRow; check: CheckRow; ad: AdRow; version: AdVersionRow }

/**
 * A live Finding of the newest full Check on the Ad's current Ad Version, dismissed by a Reviewer who did not
 * author it. A Finding of an older Ad Version or an older Check (or a caller that saw one) is `stale_version`.
 */
async function getDismissible(
  actor: Actor,
  findingId: string,
  expectedAdVersionId: string,
): Promise<Result<Dismissible, FindingsReason>> {
  const [row] = await db
    .select({ finding: findings, check: checks, ad: ads, version: adVersions })
    .from(findings)
    .innerJoin(checks, eq(checks.id, findings.checkId))
    .innerJoin(adVersions, eq(adVersions.id, findings.adVersionId))
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(findings.id, findingId), eq(findings.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const allowed = dismissalAllowed(actor, row.ad, row.version)
  if (!allowed.ok) return allowed
  if (row.version.id !== expectedAdVersionId) return err('stale_version')
  if (row.finding.state === 'dismissed') return err('already_dismissed')
  if (!isLive(row.finding.state)) return err('stale_version')
  const latest = await getLatestFullCheckId(row.version.id)
  if (latest !== row.check.id) return err('stale_version')
  return ok(row)
}

function dismissalAllowed(actor: Actor, ad: AdRow, version: AdVersionRow): Result<true, FindingsReason> {
  if (actor.role !== 'reviewer') return err('forbidden_role')
  if (version.authorId === actor.userId) return err('author_cannot_review')
  if (version.versionNumber !== ad.currentVersionNumber) return err('stale_version')
  return dismissibleIn(ad.state)
}

/** Ad states whose Verdict a Dismissal can still change. A decided Ad Version keeps the Verdict it had. */
function dismissibleIn(state: AdState): Result<true, FindingsReason> {
  switch (state) {
    case 'blocked':
    case 'non_compliant':
    case 'compliant_review_pending':
    case 'check_incomplete':
    case 'in_review':
      return ok(true)
    case 'draft':
      return err('not_checked')
    case 'checking':
      return err('check_in_progress')
    case 'approved':
      return err('already_approved')
    case 'needs_re_review':
      return err('awaiting_recheck')
    case 'changes_requested':
    case 'rejected':
      return err('not_in_review')
  }
}

function isLive(state: FindingRow['state']): boolean {
  return (LIVE_FINDING_STATES as readonly string[]).includes(state)
}

async function getLatestFullCheckId(adVersionId: string): Promise<string | undefined> {
  const [latest] = await db
    .select({ id: checks.id })
    .from(checks)
    .where(
      and(eq(checks.adVersionId, adVersionId), eq(checks.kind, 'full'), inArray(checks.state, COMPLETED)),
    )
    .orderBy(desc(checks.createdAt))
    .limit(1)
  return latest?.id
}

// ---------------------------------------------------------------------------------------------------------
// Recording

/**
 * Marks the Finding dismissed, stores the Dismissal, recomputes the Check's Verdicts and moves the Ad, with
 * its audit entry, in one transaction. A second click or another Reviewer that got there first reads as
 * `already_dismissed`; an edit in between reads as `stale_version`.
 */
async function recordDismissal(
  actor: Actor,
  { finding, check, ad, version }: Dismissible,
  reason: string,
): Promise<Result<{ dismissalId: string }, FindingsReason>> {
  const recorded = await db
    .transaction(async (tx) => {
      const marked = await tx
        .update(findings)
        .set({ state: 'dismissed' })
        .where(and(eq(findings.id, finding.id), inArray(findings.state, LIVE_FINDING_STATES)))
        .returning({ id: findings.id })
      if (marked.length === 0) throw new LostRace('already_dismissed')
      const [dismissal] = await tx
        .insert(dismissals)
        .values({
          organizationId: actor.organizationId,
          findingId: finding.id,
          reviewerId: actor.userId,
          reason,
        })
        .returning({ id: dismissals.id })
      if (!dismissal) throw new Error('Insert returned no row')

      const remaining = await tx
        .select({ layer: findings.layer, severity: findings.displaySeverity })
        .from(findings)
        .where(and(eq(findings.checkId, check.id), inArray(findings.state, LIVE_FINDING_STATES)))
      const recomputed = verdictsFor(remaining, completenessOf((check.coverage ?? []) as CheckerCoverage[]))
      await tx
        .update(checks)
        .set({
          regulatoryVerdict: recomputed.verdicts.regulatory,
          platformVerdict: recomputed.verdicts.platform,
          overallVerdict: recomputed.overall,
        })
        .where(eq(checks.id, check.id))

      const nextState = stateAfterDismissal(ad.state, recomputed.overall)
      const moved = await tx
        .update(ads)
        .set({ state: nextState })
        .where(
          and(
            eq(ads.id, ad.id),
            eq(ads.state, ad.state),
            eq(ads.currentVersionNumber, version.versionNumber),
          ),
        )
        .returning({ id: ads.id })
      if (moved.length === 0) throw new LostRace('stale_version')

      await recordAuditEntry(tx, auditActorOf(actor), {
        action: 'finding_dismissed',
        subject: { type: 'ad_version', id: version.id, adId: ad.id },
        details: {
          dismissalId: dismissal.id,
          findingId: finding.id,
          ruleId: finding.ruleId,
          severity: finding.displaySeverity,
          layer: finding.layer,
          reason,
          versionNumber: version.versionNumber,
          fromVerdict: check.overallVerdict,
          toVerdict: recomputed.overall,
          fromState: ad.state,
          toState: nextState,
        },
      })
      return dismissal.id
    })
    .then(
      (dismissalId) => ok({ dismissalId }),
      (error: unknown) => {
        if (error instanceof LostRace) return err(error.reason)
        throw error
      },
    )
  return recorded
}

/** Thrown inside the transaction to undo it when another request got there first. */
class LostRace extends Error {
  constructor(readonly reason: 'already_dismissed' | 'stale_version') {
    super(reason)
  }
}

type Recomputed = { verdicts: Record<Layer, Verdict>; overall: CheckVerdict }

/** The engine's rule (any S1 → Blocked, S2/S3 → Non-compliant), on the Findings left after Dismissals. */
function verdictsFor(
  remaining: readonly { layer: Layer; severity: FindingRow['displaySeverity'] }[],
  completeness: CheckCompleteness,
): Recomputed {
  const verdictOf = (layer: Layer) =>
    verdictForSeverities(
      remaining.filter((finding) => finding.layer === layer).map((finding) => finding.severity),
    )
  const [regulatory, platform] = LAYERS.map(verdictOf) as [Verdict, Verdict]
  return {
    verdicts: { regulatory, platform },
    overall: checkVerdictFor(worseVerdict(regulatory, platform), completeness),
  }
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}

/**
 * An Ad waiting on its Check's Verdict follows the recomputed one, the same mapping as a completed Check. An
 * Ad In review stays there: a Dismissal only ever lowers the Verdict, and the Reviewer still decides.
 */
function stateAfterDismissal(state: AdState, verdict: CheckVerdict): AdState {
  if (state === 'in_review') return state
  switch (verdict) {
    case 'blocked':
      return 'blocked'
    case 'non_compliant':
      return 'non_compliant'
    case 'compliant_review_pending':
      return 'compliant_review_pending'
    case 'incomplete':
      return 'check_incomplete'
  }
}
