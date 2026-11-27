import { and, asc, count, eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../db/client'
import { approvedClaims, auditLog, brands, productProfiles, sourceDocuments, user } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/**
 * Owned by #20: export of Product Profiles, Approved Claims and the audit trail (#1 story 70).
 * Each dataset downloads as its own JSON or CSV file; every download is logged in the audit trail.
 */

export type DataExportReason = CommonReason | 'export_failed'

export const DATA_EXPORT_DATASETS = ['product_profiles', 'approved_claims', 'audit_trail'] as const
export type DataExportDataset = (typeof DATA_EXPORT_DATASETS)[number]

export const DATA_EXPORT_FORMATS = ['json', 'csv'] as const
export type DataExportFormat = (typeof DATA_EXPORT_FORMATS)[number]

const EXPORTED_ACTION = 'organization_data.exported'
const MAX_IDEMPOTENCY_KEY_LENGTH = 100

export type DataExportSummary = { counts: Record<DataExportDataset, number> }

/** How many rows each dataset holds now. Only an Admin may export, so only an Admin may see this. */
export async function getDataExportSummary(
  actor: Actor,
): Promise<Result<DataExportSummary, DataExportReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  try {
    const organizationId = actor.organizationId
    const [[profiles], [claims], [entries]] = await Promise.all([
      db.select({ n: count() }).from(brands).where(eq(brands.organizationId, organizationId)),
      db.select({ n: count() }).from(approvedClaims).where(eq(approvedClaims.organizationId, organizationId)),
      db.select({ n: count() }).from(auditLog).where(eq(auditLog.organizationId, organizationId)),
    ])
    return ok({
      counts: {
        product_profiles: profiles?.n ?? 0,
        approved_claims: claims?.n ?? 0,
        audit_trail: entries?.n ?? 0,
      },
    })
  } catch (error) {
    console.error('data-export: counting rows failed', error)
    return err('export_failed')
  }
}

export type DataExportFile = {
  exportId: string
  fileName: string
  mediaType: string
  body: string
  rowCount: number
}

export const exportOrganizationDataInput = z.object({
  dataset: z.enum(DATA_EXPORT_DATASETS),
  format: z.enum(DATA_EXPORT_FORMATS),
  idempotencyKey: z.string().min(1).max(MAX_IDEMPOTENCY_KEY_LENGTH),
})

/**
 * Builds one dataset as a file and logs the export. An empty dataset still makes a valid file: a CSV with its
 * header row, or JSON with an empty `rows` list. Retrying with the same idempotency key logs only once.
 */
export async function exportOrganizationData(
  actor: Actor,
  input: z.infer<typeof exportOrganizationDataInput>,
): Promise<Result<DataExportFile, DataExportReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  try {
    const table = await getDatasetTable(actor.organizationId, input.dataset)
    const exportedAt = new Date()
    const exportId = await recordExport(actor, input, table.rows.length)
    return ok({
      exportId,
      fileName: fileNameFor(actor, input, exportedAt),
      mediaType: input.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      body:
        input.format === 'csv'
          ? toCsv(table)
          : toJson(actor, input.dataset, exportId, exportedAt, table.rows),
      rowCount: table.rows.length,
    })
  } catch (error) {
    console.error(`data-export: exporting ${input.dataset} as ${input.format} failed`, error)
    return err('export_failed')
  }
}

type Cell = string | number | boolean | null | readonly string[] | Readonly<Record<string, unknown>>
type Row = Record<string, Cell>
type Table = { columns: readonly string[]; rows: readonly Row[] }

function getDatasetTable(organizationId: string, dataset: DataExportDataset): Promise<Table> {
  switch (dataset) {
    case 'product_profiles':
      return getProductProfileTable(organizationId)
    case 'approved_claims':
      return getApprovedClaimTable(organizationId)
    case 'audit_trail':
      return getAuditTrailTable(organizationId)
  }
}

const PRODUCT_PROFILE_COLUMNS = [
  'brandId',
  'brandName',
  'profileStatus',
  'prescription',
  'compounded',
  'compoundingPharmacy',
  'activeIngredient',
  'relatedBrandNameDrug',
  'certificationStatus',
  'requiredDisclosures',
  'safetyInformation',
  'profileVersion',
  'confirmedAt',
  'updatedAt',
] as const

async function getProductProfileTable(organizationId: string): Promise<Table> {
  const rows = await db
    .select({ brand: brands, profile: productProfiles })
    .from(brands)
    .leftJoin(productProfiles, eq(productProfiles.brandId, brands.id))
    .where(eq(brands.organizationId, organizationId))
    .orderBy(asc(brands.name))
  return {
    columns: PRODUCT_PROFILE_COLUMNS,
    rows: rows.map(({ brand, profile }) => ({
      brandId: brand.id,
      brandName: brand.name,
      profileStatus: profile?.status ?? 'none',
      prescription: profile?.prescription ?? null,
      compounded: profile?.compounded ?? null,
      compoundingPharmacy: profile?.compoundingPharmacy ?? null,
      activeIngredient: profile?.activeIngredient ?? null,
      relatedBrandNameDrug: profile?.relatedBrandNameDrug ?? null,
      certificationStatus: profile?.certificationStatus ?? null,
      requiredDisclosures: profile?.requiredDisclosures ?? [],
      safetyInformation: profile?.safetyInformation ?? null,
      profileVersion: profile?.version ?? null,
      confirmedAt: isoOrNull(profile?.confirmedAt),
      updatedAt: isoOrNull(profile?.updatedAt ?? brand.updatedAt),
    })),
  }
}

const APPROVED_CLAIM_COLUMNS = [
  'claimId',
  'brandId',
  'brandName',
  'text',
  'status',
  'sourceDocumentId',
  'sourceDocumentTitle',
  'sourceDocumentKind',
  'sourcePage',
  'createdBy',
  'createdAt',
] as const

async function getApprovedClaimTable(organizationId: string): Promise<Table> {
  const rows = await db
    .select({
      claim: approvedClaims,
      brandName: brands.name,
      document: { title: sourceDocuments.title, kind: sourceDocuments.kind },
      createdBy: user.name,
    })
    .from(approvedClaims)
    .innerJoin(brands, eq(brands.id, approvedClaims.brandId))
    .innerJoin(sourceDocuments, eq(sourceDocuments.id, approvedClaims.sourceDocumentId))
    .leftJoin(user, eq(user.id, approvedClaims.createdById))
    .where(eq(approvedClaims.organizationId, organizationId))
    .orderBy(asc(brands.name), asc(approvedClaims.createdAt))
  return {
    columns: APPROVED_CLAIM_COLUMNS,
    rows: rows.map(({ claim, brandName, document, createdBy }) => ({
      claimId: claim.id,
      brandId: claim.brandId,
      brandName,
      text: claim.text,
      status: claim.status,
      sourceDocumentId: claim.sourceDocumentId,
      sourceDocumentTitle: document.title,
      sourceDocumentKind: document.kind,
      sourcePage: claim.sourcePage,
      createdBy: createdBy ?? 'Former member',
      createdAt: claim.createdAt.toISOString(),
    })),
  }
}

const AUDIT_TRAIL_COLUMNS = [
  'entryId',
  'at',
  'actorKind',
  'actorId',
  'actorName',
  'action',
  'subjectType',
  'subjectId',
  'details',
] as const

async function getAuditTrailTable(organizationId: string): Promise<Table> {
  const rows = await db
    .select({ entry: auditLog, actorName: user.name })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(eq(auditLog.organizationId, organizationId))
    // Insertion order, as the per-Ad trail reads it: created_at has whole-second resolution.
    .orderBy(sql`${auditLog}.rowid`)
  return {
    columns: AUDIT_TRAIL_COLUMNS,
    rows: rows.map(({ entry, actorName }) => ({
      entryId: entry.id,
      at: entry.createdAt.toISOString(),
      actorKind: entry.actorKind,
      actorId: entry.actorId,
      actorName: entry.actorKind === 'member' ? (actorName ?? 'Former member') : 'System',
      action: entry.action,
      subjectType: entry.subjectType,
      subjectId: entry.subjectId,
      details: entry.details ?? {},
    })),
  }
}

/**
 * Appends the export to the audit trail and returns its export id. A retry with the same idempotency key finds
 * the entry it already wrote and returns that id instead of logging twice.
 */
async function recordExport(
  actor: Actor,
  input: z.infer<typeof exportOrganizationDataInput>,
  rowCount: number,
): Promise<string> {
  const [existing] = await db
    .select({ exportId: sql<string>`json_extract(${auditLog.details}, '$.exportId')` })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.organizationId, actor.organizationId),
        eq(auditLog.action, EXPORTED_ACTION),
        eq(sql`json_extract(${auditLog.details}, '$.idempotencyKey')`, input.idempotencyKey),
      ),
    )
  if (existing) return existing.exportId
  const exportId = crypto.randomUUID()
  await db.insert(auditLog).values({
    organizationId: actor.organizationId,
    actorKind: 'member',
    actorId: actor.userId,
    action: EXPORTED_ACTION,
    subjectType: 'organization',
    subjectId: actor.organizationId,
    details: {
      exportId,
      dataset: input.dataset,
      format: input.format,
      rowCount,
      idempotencyKey: input.idempotencyKey,
    },
  })
  return exportId
}

function toJson(
  actor: Actor,
  dataset: DataExportDataset,
  exportId: string,
  exportedAt: Date,
  rows: readonly Row[],
): string {
  const organization = { id: actor.organizationId, name: actor.organizationName }
  return JSON.stringify(
    { organization, dataset, exportId, exportedAt: exportedAt.toISOString(), rows },
    null,
    2,
  )
}

/** RFC 4180 CSV with CRLF line ends; lists join with " | " and objects are written as JSON. */
function toCsv(table: Table): string {
  const lines = [
    table.columns,
    ...table.rows.map((row) => table.columns.map((column) => csvText(row[column]))),
  ]
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

function csvText(value: Cell | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.join(' | ')
  return JSON.stringify(value)
}

/** Quotes when needed, and defuses text a spreadsheet would run as a formula. */
function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function fileNameFor(
  actor: Actor,
  input: z.infer<typeof exportOrganizationDataInput>,
  exportedAt: Date,
): string {
  const slug =
    actor.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'organization'
  const date = exportedAt.toISOString().slice(0, 10)
  return `${slug}-${input.dataset.replaceAll('_', '-')}-${date}.${input.format}`
}

function isoOrNull(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null
}
