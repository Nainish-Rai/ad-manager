import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'

import type { CheckResult } from '../compliance'
import type { FindingSpan } from '../compliance/types'
import { db } from '../db/client'
import { adVersions, ads, auditLog, findings, rewrites } from '../db/schema'
import { transition } from '../domain/lifecycle'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import { suggestRewrites as generateRewrites } from '../generation/rewrites'
import { editAd, runQuickCheck, type AdsReason } from './ads'
import { getCheckRun } from './ads-check'
import { fieldSpecsFor } from './ads-fields'

/** Owned by #12: Rewrites for Findings, each re-checked to add no new Findings. */

export type RewritesReason = AdsReason | 'no_safe_rewrite' | 'not_rewritable'

export type RewriteView = { id: string; text: string; field: string; start: number; end: number }

export const suggestRewritesInput = z.object({ findingId: z.string(), expectedAdVersionId: z.string() })
/**
 * One to three Rewrites for an open Finding of the current Ad Version. Suggestions are kept per Ad Version, so
 * asking again returns the stored ones instead of calling the model.
 */
export async function suggestRewrites(
  actor: Actor,
  input: z.infer<typeof suggestRewritesInput>,
): Promise<Result<{ rewrites: readonly RewriteView[] }, RewritesReason>> {
  const target = await getEditableFinding(actor, input.findingId, input.expectedAdVersionId)
  if (!target.ok) return target
  const { finding, ad, version } = target.value
  const stored = await getStoredRewrites(finding.id, version.id)
  if (stored.length > 0) return ok({ rewrites: stored })
  const limit = fieldSpecsFor(ad.channel).find((spec) => spec.key === finding.span.field)?.limit
  if (finding.span.source !== 'ad_field' || limit === undefined) return err('not_rewritable')
  const run = await getCheckRun(
    {
      organizationId: actor.organizationId,
      brandId: ad.brandId,
      adVersion: {
        id: version.id,
        channel: ad.channel,
        fields: version.fields,
        imagePath: version.imagePath,
        destinationUrl: version.destinationUrl,
      },
    },
    { destination: 'skip' },
  )
  const generated = await generateRewrites(finding, { check: run, fieldLimit: limit })
  if (!generated.ok) return generated
  const saved = await db
    .insert(rewrites)
    .values(
      generated.value.rewrites.map((candidate) => ({
        organizationId: actor.organizationId,
        findingId: finding.id,
        adVersionId: version.id,
        field: finding.span.field,
        spanStart: finding.span.start,
        spanEnd: finding.span.end,
        originalText: finding.span.text,
        text: candidate.text,
      })),
    )
    .returning()
  return ok({ rewrites: saved.map(toView) })
}

/** The Quick Check applying a Rewrite re-runs on the new Ad Version. Its failure never undoes the Rewrite. */
export type QuickCheckAfterRewrite =
  { status: 'done'; result: CheckResult } | { status: 'failed'; reason: AdsReason }

export const applyRewriteInput = z.object({
  findingId: z.string(),
  rewriteId: z.string(),
  expectedAdVersionId: z.string(),
})
/**
 * Replaces the Finding's span with the Rewrite through the ads edit service, so the new Ad Version follows the
 * lifecycle and optimistic concurrency like any edit, then re-runs the Quick Check on it.
 */
export async function applyRewrite(
  actor: Actor,
  input: z.infer<typeof applyRewriteInput>,
): Promise<Result<{ adVersionId: string; quickCheck: QuickCheckAfterRewrite }, RewritesReason>> {
  const target = await getEditableFinding(actor, input.findingId, input.expectedAdVersionId)
  if (!target.ok) return target
  const { finding, ad, version } = target.value
  const [rewrite] = await db
    .select()
    .from(rewrites)
    .where(and(eq(rewrites.id, input.rewriteId), eq(rewrites.findingId, finding.id)))
  if (!rewrite) return err('not_found')
  if (rewrite.adVersionId !== version.id || rewrite.state !== 'suggested') return err('stale_version')
  const current = version.fields[rewrite.field] ?? ''
  if (current.slice(rewrite.spanStart, rewrite.spanEnd) !== rewrite.originalText) return err('stale_version')
  const fields = {
    ...version.fields,
    [rewrite.field]: current.slice(0, rewrite.spanStart) + rewrite.text + current.slice(rewrite.spanEnd),
  }
  const edited = await editAd(
    actor,
    {
      adId: ad.id,
      expectedAdVersionId: version.id,
      fields,
      destinationUrl: version.destinationUrl ?? undefined,
    },
    { origin: 'rewrite' },
  )
  if (!edited.ok) return edited
  await markApplied(actor, { rewriteId: rewrite.id, findingId: finding.id, adId: ad.id, ...edited.value })
  const checked = await runQuickCheck(actor, { adId: ad.id, channel: ad.channel, fields })
  const quickCheck: QuickCheckAfterRewrite = checked.ok
    ? { status: 'done', result: checked.value.result }
    : { status: 'failed', reason: checked.reason }
  return ok({ adVersionId: edited.value.adVersionId, quickCheck })
}

// ---------------------------------------------------------------------------------------------------------

type Target = {
  finding: { id: string; ruleId: string; message: string; citation: string; span: FindingSpan }
  ad: typeof ads.$inferSelect
  version: typeof adVersions.$inferSelect
}

/**
 * An open Finding on the Ad's current Ad Version, which the actor may edit. A Finding of an older Ad Version
 * (or a caller that saw an older one) is `stale_version`.
 */
async function getEditableFinding(
  actor: Actor,
  findingId: string,
  expectedAdVersionId: string,
): Promise<Result<Target, RewritesReason>> {
  const [row] = await db
    .select({ finding: findings, ad: ads, version: adVersions })
    .from(findings)
    .innerJoin(adVersions, eq(adVersions.id, findings.adVersionId))
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(findings.id, findingId), eq(findings.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const { finding, ad, version } = row
  if (version.id !== expectedAdVersionId || version.versionNumber !== ad.currentVersionNumber) {
    return err('stale_version')
  }
  const editable = transition(
    { state: ad.state, authorId: version.authorId },
    { type: 'edit' },
    { kind: 'member', userId: actor.userId, role: actor.role },
  )
  if (!editable.ok) return editable
  if (finding.state !== 'open' && finding.state !== 'justified') return err('invalid_transition')
  return ok({
    finding: {
      id: finding.id,
      ruleId: finding.ruleId,
      message: finding.message,
      citation: finding.citation,
      span: finding.span as FindingSpan,
    },
    ad,
    version,
  })
}

async function getStoredRewrites(findingId: string, adVersionId: string): Promise<RewriteView[]> {
  const rows = await db
    .select()
    .from(rewrites)
    .where(
      and(
        eq(rewrites.findingId, findingId),
        eq(rewrites.adVersionId, adVersionId),
        eq(rewrites.state, 'suggested'),
      ),
    )
    .orderBy(asc(rewrites.createdAt))
  return rows.map(toView)
}

function toView(row: typeof rewrites.$inferSelect): RewriteView {
  return { id: row.id, text: row.text, field: row.field, start: row.spanStart, end: row.spanEnd }
}

/** The edit superseded the prior Ad Version's Findings; the one this Rewrite fixed reads as resolved. */
async function markApplied(
  actor: Actor,
  applied: { rewriteId: string; findingId: string; adId: string; adVersionId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(rewrites)
      .set({ state: 'applied', appliedAdVersionId: applied.adVersionId })
      .where(eq(rewrites.id, applied.rewriteId))
    await tx.update(findings).set({ state: 'resolved_by_rewrite' }).where(eq(findings.id, applied.findingId))
    await tx.insert(auditLog).values({
      organizationId: actor.organizationId,
      actorKind: 'member',
      actorId: actor.userId,
      action: 'rewrite_applied',
      subjectType: 'ad',
      subjectId: applied.adId,
      details: {
        rewriteId: applied.rewriteId,
        findingId: applied.findingId,
        adVersionId: applied.adVersionId,
      },
    })
  })
}
