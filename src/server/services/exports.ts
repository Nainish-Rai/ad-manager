import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'

import { exportConnector, type ConnectorReason } from '../connectors'
import { db } from '../db/client'
import {
  adVersions,
  ads,
  brands,
  checks,
  dismissals,
  exports,
  findings,
  justifications,
  organization,
  reviews,
  user,
  workflowSteps,
} from '../db/schema'
import { bundleFileName, getExportBundle, type ApprovedAdVersion, type ExportImage } from '../export'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import type { AdState } from '../domain/states'
import type { FindingSpan } from '../compliance/types'
import { adTitle, fieldSpecsFor, type Channel, type FieldSpec } from './ads-fields'
import { auditActorOf, recordAuditEntry } from './audit'
import { getStoredImage } from './creatives-storage'

/**
 * Exports of Approved Ad Versions only; every export is logged (#1 stories 56-58). An Ad Version is
 * exportable while it is its Ad's current one, the Ad is Approved or Needs re-review, and a signed approving
 * Review exists for it. Every attempt, denied ones included, gets an exports row and an audit entry.
 */

export type ExportsReason =
  CommonReason | ConnectorReason | 'not_approved' | 'export_failed' | 're_review_unconfirmed'

/** Ad states whose current Ad Version carries an approving Review. */
const EXPORTABLE_STATES: readonly AdState[] = ['approved', 'needs_re_review']
const COMPLETED_CHECK_STATES = ['completed', 'completed_with_gaps'] as const

// ---------------------------------------------------------------------------------------------------------
// Commands

/**
 * Builds the ZIP for an Approved Ad Version. An Ad flagged Needs re-review is exported only once the person
 * confirmed the warning (`confirmReReview: 'needs_re_review'`), else `re_review_unconfirmed`.
 */
export const exportAdVersionInput = z.object({
  adVersionId: z.string(),
  idempotencyKey: z.string().min(1),
  confirmReReview: z.literal('needs_re_review').optional(),
})
export async function exportAdVersion(
  actor: Actor,
  input: z.infer<typeof exportAdVersionInput>,
): Promise<Result<{ exportId: string }, ExportsReason>> {
  const key = `export:${input.idempotencyKey}`
  const replay = await getReplay(key)
  if (replay) return ok(replay)
  const approval = await getApproval(actor, input.adVersionId)
  if (!approval.ok) return approval
  if (approval.value.status === 'not_approved') return deny(actor, approval.value, 'zip')
  const approved = approval.value
  if (approved.ad.state === 'needs_re_review' && !input.confirmReReview) return err('re_review_unconfirmed')
  const exportId = crypto.randomUUID()
  const published = await publishSafely(actor, await getApprovedAdVersion(actor, approved, exportId))
  if (!published.ok) {
    await recordAuditEntry(db, auditActorOf(actor), {
      action: 'export_failed',
      subject: subjectOf(approved),
      details: { versionNumber: approved.version.versionNumber, reason: published.reason },
    })
    return published
  }
  await db.transaction(async (tx) => {
    await tx.insert(exports).values({
      id: exportId,
      organizationId: actor.organizationId,
      adVersionId: approved.version.id,
      kind: 'zip',
      state: 'ready',
      requestedById: actor.userId,
      filePath: published.value,
    })
    await recordAuditEntry(tx, auditActorOf(actor), {
      action: 'export_created',
      subject: subjectOf(approved),
      details: {
        exportId,
        kind: 'zip',
        versionNumber: approved.version.versionNumber,
        reviewId: approved.review.id,
        needsReReview: approved.ad.state === 'needs_re_review',
      },
    })
  })
  await db
    .insert(workflowSteps)
    .values({ idempotencyKey: key, step: 'export_ad_version', result: { exportId } })
    .onConflictDoNothing()
  return ok({ exportId })
}

/** Logs one field copied to the clipboard. The copy itself happens in the browser. */
export const recordFieldCopyInput = z.object({ adVersionId: z.string(), field: z.string() })
export async function recordFieldCopy(
  actor: Actor,
  input: z.infer<typeof recordFieldCopyInput>,
): Promise<Result<{ exportId: string }, ExportsReason>> {
  const approval = await getApproval(actor, input.adVersionId)
  if (!approval.ok) return approval
  if (approval.value.status === 'not_approved') return deny(actor, approval.value, 'field_copy')
  const approved = approval.value
  if (!(input.field in approved.version.fields)) return err('invalid_input')
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(exports)
      .values({
        organizationId: actor.organizationId,
        adVersionId: approved.version.id,
        kind: 'field_copy',
        state: 'downloaded',
        requestedById: actor.userId,
      })
      .returning({ id: exports.id })
    if (!row) throw new Error('Insert returned no row')
    await recordAuditEntry(tx, auditActorOf(actor), {
      action: 'export_field_copied',
      subject: subjectOf(approved),
      details: {
        exportId: row.id,
        kind: 'field_copy',
        field: input.field,
        versionNumber: approved.version.versionNumber,
        needsReReview: approved.ad.state === 'needs_re_review',
      },
    })
    return ok({ exportId: row.id })
  })
}

/**
 * The ZIP of a ready export, for the download route. The Ad Version must still be approved and current, so
 * a bundle generated before an edit cannot be fetched afterwards. Marks the export downloaded.
 */
export async function downloadExport(
  actor: Actor,
  exportId: string,
): Promise<Result<{ fileName: string; data: Uint8Array }, ExportsReason>> {
  const [row] = await db
    .select({
      export: exports,
      brandName: brands.name,
      fields: adVersions.fields,
      number: adVersions.versionNumber,
    })
    .from(exports)
    .innerJoin(adVersions, eq(adVersions.id, exports.adVersionId))
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .where(
      and(
        eq(exports.id, exportId),
        eq(exports.organizationId, actor.organizationId),
        eq(exports.kind, 'zip'),
      ),
    )
  if (!row?.export.filePath || row.export.state === 'denied') return err('not_found')
  const approval = await getApproval(actor, row.export.adVersionId)
  if (!approval.ok) return approval
  if (approval.value.status === 'not_approved') return deny(actor, approval.value, 'zip')
  const approved = approval.value
  const data = await getExportBundle(row.export.filePath)
  if (!data) return err('export_failed')
  await db.transaction(async (tx) => {
    await tx.update(exports).set({ state: 'downloaded' }).where(eq(exports.id, exportId))
    await recordAuditEntry(tx, auditActorOf(actor), {
      action: 'export_downloaded',
      subject: subjectOf(approved),
      details: { exportId, kind: 'zip', versionNumber: row.number },
    })
  })
  const fileName = bundleFileName({
    brandName: row.brandName,
    title: adTitle(row.fields),
    versionNumber: row.number,
  })
  return ok({ fileName, data })
}

// ---------------------------------------------------------------------------------------------------------
// Queries

export type ExportField = FieldSpec & { value: string }

/** What the export panel on an Ad shows for its current Ad Version. */
export type ExportPanel =
  | { status: 'not_approved'; adState: AdState }
  | {
      status: 'ready'
      adVersionId: string
      versionNumber: number
      channel: Channel
      needsReReview: boolean
      fields: readonly ExportField[]
      approvedBy: { name: string; signedAt: Date }
      lastExport:
        { status: 'none' } | { status: 'exported'; at: Date; byName: string; state: 'ready' | 'downloaded' }
    }

export async function getExportPanel(
  actor: Actor,
  adId: string,
): Promise<Result<ExportPanel, ExportsReason>> {
  const [current] = await db
    .select({ id: adVersions.id })
    .from(adVersions)
    .innerJoin(ads, and(eq(ads.id, adVersions.adId), eq(ads.currentVersionNumber, adVersions.versionNumber)))
    .where(and(eq(ads.id, adId), eq(ads.organizationId, actor.organizationId)))
  if (!current) return err('not_found')
  const approval = await getApproval(actor, current.id)
  if (!approval.ok) return approval
  if (approval.value.status === 'not_approved')
    return ok({ status: 'not_approved', adState: approval.value.adState })
  const { ad, version, review, reviewerName } = approval.value
  const fields = fieldSpecsFor(ad.channel)
    .filter((spec) => version.fields[spec.key])
    .map((spec) => ({ ...spec, value: version.fields[spec.key] ?? '' }))
  return ok({
    status: 'ready',
    adVersionId: version.id,
    versionNumber: version.versionNumber,
    channel: ad.channel,
    needsReReview: ad.state === 'needs_re_review',
    fields,
    approvedBy: { name: reviewerName, signedAt: review.signedAt ?? review.createdAt },
    lastExport: await getLastZipExport(version.id),
  })
}

async function getLastZipExport(
  adVersionId: string,
): Promise<Extract<ExportPanel, { status: 'ready' }>['lastExport']> {
  const [last] = await db
    .select({ createdAt: exports.createdAt, state: exports.state, byName: user.name })
    .from(exports)
    .innerJoin(user, eq(user.id, exports.requestedById))
    .where(
      and(
        eq(exports.adVersionId, adVersionId),
        eq(exports.kind, 'zip'),
        inArray(exports.state, ['ready', 'downloaded']),
      ),
    )
    .orderBy(desc(exports.createdAt))
    .limit(1)
  if (!last || (last.state !== 'ready' && last.state !== 'downloaded')) return { status: 'none' }
  return { status: 'exported', at: last.createdAt, byName: last.byName, state: last.state }
}

// ---------------------------------------------------------------------------------------------------------
// Approval

type AdRow = typeof ads.$inferSelect
type AdVersionRow = typeof adVersions.$inferSelect
type ReviewRow = typeof reviews.$inferSelect

type Approved = {
  status: 'approved'
  ad: AdRow
  version: AdVersionRow
  review: ReviewRow
  reviewerName: string
  reviewerEmail: string
}
type NotApproved = { status: 'not_approved'; ad: AdRow; version: AdVersionRow; adState: AdState }

const reviewer = alias(user, 'reviewer')

async function getApproval(
  actor: Actor,
  adVersionId: string,
): Promise<Result<Approved | NotApproved, ExportsReason>> {
  const [row] = await db
    .select({ ad: ads, version: adVersions })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(eq(adVersions.id, adVersionId), eq(ads.organizationId, actor.organizationId)))
  if (!row) return err('not_found')
  const notApproved: NotApproved = { status: 'not_approved', ...row, adState: row.ad.state }
  const current = row.version.versionNumber === row.ad.currentVersionNumber
  if (!current || !EXPORTABLE_STATES.includes(row.ad.state)) return ok(notApproved)
  const [signed] = await db
    .select({ review: reviews, reviewerName: reviewer.name, reviewerEmail: reviewer.email })
    .from(reviews)
    .innerJoin(reviewer, eq(reviewer.id, reviews.reviewerId))
    .where(and(eq(reviews.adVersionId, adVersionId), eq(reviews.state, 'approved')))
    .orderBy(desc(reviews.createdAt))
    .limit(1)
  if (!signed?.review.signedAt || !signed.review.signatureMeaning) return ok(notApproved)
  return ok({ status: 'approved', ...row, ...signed })
}

/** Logs a refused export and returns `not_approved`. */
async function deny(
  actor: Actor,
  { ad, version, adState }: NotApproved,
  kind: 'zip' | 'field_copy',
): Promise<Result<never, ExportsReason>> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(exports)
      .values({
        organizationId: actor.organizationId,
        adVersionId: version.id,
        kind,
        state: 'denied',
        requestedById: actor.userId,
      })
      .returning({ id: exports.id })
    await recordAuditEntry(tx, auditActorOf(actor), {
      action: 'export_denied',
      subject: { type: 'ad_version', id: version.id, adId: ad.id },
      details: {
        exportId: row?.id,
        kind,
        versionNumber: version.versionNumber,
        adState,
        reason: 'not_approved',
      },
    })
  })
  return err('not_approved')
}

function subjectOf({ ad, version }: { ad: AdRow; version: AdVersionRow }) {
  return { type: 'ad_version' as const, id: version.id, adId: ad.id }
}

// ---------------------------------------------------------------------------------------------------------
// Gathering the export

async function publishSafely(
  actor: Actor,
  approved: ApprovedAdVersion,
): Promise<Result<string, ExportsReason>> {
  try {
    const receipt = await exportConnector.publish(actor.organizationId, approved)
    if (!receipt.ok) return receipt
    return receipt.value.kind === 'file' ? ok(receipt.value.storedPath) : err('export_failed')
  } catch (error) {
    console.error('Export bundle generation failed', { exportId: approved.exportId, error })
    return err('export_failed')
  }
}

async function getApprovedAdVersion(
  actor: Actor,
  approved: Approved,
  exportId: string,
): Promise<ApprovedAdVersion> {
  const { ad, version, review } = approved
  const [names] = await db
    .select({ brandName: brands.name, organizationName: organization.name, authorName: user.name })
    .from(brands)
    .innerJoin(organization, eq(organization.id, brands.organizationId))
    .innerJoin(user, eq(user.id, version.authorId))
    .where(eq(brands.id, ad.brandId))
  const check = await getLatestFullCheck(version.id)
  return {
    exportId,
    generatedAt: new Date(),
    organizationName: names?.organizationName ?? actor.organizationName,
    brandName: names?.brandName ?? 'Brand',
    ad: { id: ad.id, channel: ad.channel, needsReReview: ad.state === 'needs_re_review' },
    version: {
      id: version.id,
      number: version.versionNumber,
      title: adTitle(version.fields),
      fields: version.fields,
      destinationUrl: version.destinationUrl,
      authorName: names?.authorName ?? 'Former member',
      createdAt: version.createdAt,
      image: await getExportImage(version.imagePath),
    },
    check: check
      ? {
          status: 'completed',
          checkId: check.id,
          completedAt: check.completedAt ?? check.createdAt,
          overallVerdict: check.overallVerdict ?? 'incomplete',
          verdicts: {
            regulatory: check.regulatoryVerdict ?? 'compliant_review_pending',
            platform: check.platformVerdict ?? 'compliant_review_pending',
          },
          rulePackVersions: check.rulePackVersions ?? {},
          judge:
            check.model && check.promptHash
              ? { status: 'called', model: check.model, promptHash: check.promptHash }
              : { status: 'not_called' },
        }
      : { status: 'not_checked' },
    findings: check ? await getExportFindings(check.id) : [],
    signature: {
      reviewId: review.id,
      reviewerName: approved.reviewerName,
      reviewerEmail: approved.reviewerEmail,
      meaning: review.signatureMeaning ?? '',
      signedAt: review.signedAt ?? review.createdAt,
      reauthenticatedAt: review.reauthenticatedAt ?? review.signedAt ?? review.createdAt,
    },
  }
}

async function getLatestFullCheck(adVersionId: string) {
  const [row] = await db
    .select()
    .from(checks)
    .where(
      and(
        eq(checks.adVersionId, adVersionId),
        eq(checks.kind, 'full'),
        inArray(checks.state, COMPLETED_CHECK_STATES),
      ),
    )
    .orderBy(desc(checks.createdAt))
    .limit(1)
  return row
}

const dismisser = alias(user, 'dismisser')

async function getExportFindings(checkId: string): Promise<ApprovedAdVersion['findings']> {
  const rows = await db
    .select({
      finding: findings,
      dismissal: dismissals,
      dismisserName: dismisser.name,
      justification: justifications.text,
    })
    .from(findings)
    .leftJoin(dismissals, eq(dismissals.findingId, findings.id))
    .leftJoin(dismisser, eq(dismisser.id, dismissals.reviewerId))
    .leftJoin(justifications, eq(justifications.findingId, findings.id))
    .where(eq(findings.checkId, checkId))
    .orderBy(asc(findings.displaySeverity))
  return rows.map(({ finding, dismissal, dismisserName, justification }) => ({
    ruleId: finding.ruleId,
    layer: finding.layer,
    displaySeverity: finding.displaySeverity,
    state: finding.state,
    message: finding.message,
    citation: finding.citation,
    spanText: (finding.span as FindingSpan).text ?? '',
    dismissal: dismissal
      ? {
          status: 'dismissed',
          reason: dismissal.reason,
          reviewerName: dismisserName ?? 'Former member',
          at: dismissal.createdAt,
        }
      : { status: 'none' },
    justification: justification === null ? { status: 'none' } : { status: 'given', text: justification },
  }))
}

async function getExportImage(imagePath: string | null): Promise<ExportImage> {
  if (!imagePath) return { status: 'none' }
  const fileName = imagePath.split('/').at(-1) ?? 'creative'
  const image = await getStoredImage(imagePath)
  return image.ok ? { status: 'attached', fileName, data: image.value.data } : { status: 'missing', fileName }
}

async function getReplay(key: string): Promise<{ exportId: string } | undefined> {
  const [replay] = await db
    .select({ result: workflowSteps.result })
    .from(workflowSteps)
    .where(eq(workflowSteps.idempotencyKey, key))
  return replay ? (replay.result as { exportId: string }) : undefined
}
