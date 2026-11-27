import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

import { reauthenticate } from '../auth'
import { db } from '../db/client'
import { adVersions, ads, reviews, workflowSteps } from '../db/schema'
import { transition, type AdEvent, type LifecycleActor, type LifecycleReason } from '../domain/lifecycle'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState } from '../domain/states'
import { auditActorOf, recordAuditEntry } from './audit'
import { MAX_REVIEW_COMMENT_LENGTH, SIGNATURE_MEANING } from './reviews-signature'

/** Owned by #11: the review queue, re-authenticated signatures and the audit trail. */

export type ReviewsReason = CommonReason | LifecycleReason | 'reauth_failed' | 'missing_comment'

export { MAX_REVIEW_COMMENT_LENGTH, SIGNATURE_MEANING } from './reviews-signature'

const comment = z.string().trim().max(MAX_REVIEW_COMMENT_LENGTH)

/** `praise` is optional and shown to the Marketer with "Approved by <name>". */
export const approveAdVersionInput = z.object({
  adVersionId: z.string(),
  password: z.string().min(1),
  praise: comment.optional(),
  idempotencyKey: z.string(),
})
export async function approveAdVersion(
  actor: Actor,
  input: z.infer<typeof approveAdVersionInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return decideOnce(`approve:${input.idempotencyKey}`, async () => {
    const decidable = await getDecidable(actor, input.adVersionId, { type: 'approve' })
    if (!decidable.ok) return decidable
    const reauthenticated = await reauthenticate(actor, input.password)
    if (!reauthenticated.ok) {
      await recordAuditEntry(db, auditActorOf(actor), {
        action: 'signature_reauth_failed',
        subject: subjectOf(decidable.value),
        details: {},
      })
      return reauthenticated
    }
    const signedAt = new Date()
    return recordDecision(actor, decidable.value, {
      state: 'approved',
      comment: input.praise || null,
      signatureMeaning: SIGNATURE_MEANING,
      signedAt,
      reauthenticatedAt: signedAt,
    })
  })
}

export const requestChangesInput = z.object({
  adVersionId: z.string(),
  comment,
  idempotencyKey: z.string(),
})
export async function requestChanges(
  actor: Actor,
  input: z.infer<typeof requestChangesInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return decideOnce(`request_changes:${input.idempotencyKey}`, async () => {
    const decidable = await getDecidable(actor, input.adVersionId, { type: 'request_changes' })
    if (!decidable.ok) return decidable
    if (!input.comment) return err('missing_comment')
    return recordDecision(actor, decidable.value, { state: 'changes_requested', comment: input.comment })
  })
}

export const rejectAdVersionInput = z.object({
  adVersionId: z.string(),
  comment,
  idempotencyKey: z.string(),
})
export async function rejectAdVersion(
  actor: Actor,
  input: z.infer<typeof rejectAdVersionInput>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  return decideOnce(`reject:${input.idempotencyKey}`, async () => {
    const decidable = await getDecidable(actor, input.adVersionId, { type: 'reject' })
    if (!decidable.ok) return decidable
    if (!input.comment) return err('missing_comment')
    return recordDecision(actor, decidable.value, { state: 'rejected', comment: input.comment })
  })
}

// ---------------------------------------------------------------------------------------------------------
// Deciding

type AdRow = typeof ads.$inferSelect
type AdVersionRow = typeof adVersions.$inferSelect
type ReviewEvent = Extract<AdEvent, { type: 'approve' | 'request_changes' | 'reject' }>

/** An Ad Version a Reviewer may decide on now, and the state the decision moves its Ad to. */
type Decidable = { ad: AdRow; version: AdVersionRow; event: ReviewEvent; nextState: AdState }

type Decision = {
  state: 'approved' | 'changes_requested' | 'rejected'
  comment: string | null
  signatureMeaning?: string
  signedAt?: Date
  reauthenticatedAt?: Date
}

/**
 * The Ad Version must still be its Ad's current one (else `stale_version`), and the lifecycle must allow
 * this Reviewer to decide on it (`author_cannot_review`, `not_in_review`, …). Checked before asking for the
 * password, so a denied Reviewer is told why without signing.
 */
async function getDecidable(
  actor: Actor,
  adVersionId: string,
  event: ReviewEvent,
): Promise<Result<Decidable, ReviewsReason>> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(adVersions.id, adVersionId), eq(ads.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  if (row.version.versionNumber !== row.ad.currentVersionNumber) return err('stale_version')
  const next = transition({ state: row.ad.state, authorId: row.version.authorId }, event, memberOf(actor))
  if (!next.ok) return next
  return ok({ ...row, event, nextState: next.value })
}

/** Moves the Ad, stores the Review and its audit entry in one transaction. */
async function recordDecision(
  actor: Actor,
  { ad, version, nextState }: Decidable,
  decision: Decision,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  const decided = await db.transaction(async (tx) => {
    const moved = await tx
      .update(ads)
      .set({ state: nextState })
      .where(
        and(eq(ads.id, ad.id), eq(ads.state, ad.state), eq(ads.currentVersionNumber, version.versionNumber)),
      )
      .returning({ id: ads.id })
    if (moved.length === 0) return undefined
    const [review] = await tx
      .insert(reviews)
      .values({
        organizationId: actor.organizationId,
        adVersionId: version.id,
        reviewerId: actor.userId,
        ...decision,
      })
      .returning({ id: reviews.id })
    if (!review) throw new Error('Insert returned no row')
    await recordAuditEntry(tx, auditActorOf(actor), {
      action: `review_${decision.state}`,
      subject: { type: 'ad_version', id: version.id, adId: ad.id },
      details: {
        reviewId: review.id,
        versionNumber: version.versionNumber,
        fromState: ad.state,
        toState: nextState,
        ...(decision.signatureMeaning ? { signatureMeaning: decision.signatureMeaning } : {}),
        ...(decision.comment ? { comment: decision.comment } : {}),
      },
    })
    return review.id
  })
  return decided ? ok({ reviewId: decided }) : err(await reasonForLostRace(actor, version.id))
}

/** Another tab, Reviewer or Marketer got there first: say whether the Ad Version moved on or was decided. */
async function reasonForLostRace(actor: Actor, adVersionId: string): Promise<ReviewsReason> {
  const fresh = await getDecidable(actor, adVersionId, { type: 'approve' })
  return fresh.ok ? 'invalid_transition' : fresh.reason
}

function subjectOf({ ad, version }: Decidable) {
  return { type: 'ad_version' as const, id: version.id, adId: ad.id }
}

function memberOf(actor: Actor): LifecycleActor {
  return { kind: 'member', userId: actor.userId, role: actor.role }
}

// ---------------------------------------------------------------------------------------------------------
// Idempotency: a double click or a retried request returns the first decision instead of a second Review.

async function decideOnce(
  key: string,
  decide: () => Promise<Result<{ reviewId: string }, ReviewsReason>>,
): Promise<Result<{ reviewId: string }, ReviewsReason>> {
  const [replay] = await db
    .select({ result: workflowSteps.result })
    .from(workflowSteps)
    .where(eq(workflowSteps.idempotencyKey, key))
  if (replay) return ok(replay.result as { reviewId: string })
  const result = await decide()
  if (result.ok) {
    await db
      .insert(workflowSteps)
      .values({ idempotencyKey: key, step: 'review_ad_version', result: result.value })
      .onConflictDoNothing()
  }
  return result
}
