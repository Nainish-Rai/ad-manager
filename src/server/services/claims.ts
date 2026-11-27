import { and, asc, count, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import { generateStructured } from '../ai'
import {
  claimFindings,
  matchClaims,
  type ApprovedClaimRef,
  type CheckInput,
  type ClaimCandidate,
  type ClaimMatch,
  type CheckerFailure,
  type ClaimSearch,
  type StructuredModel,
} from '../compliance'
import { db } from '../db/client'
import {
  approvedClaimEmbeddings,
  approvedClaims,
  auditLog,
  brands,
  sourceDocumentPages,
  sourceDocuments,
  user,
} from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import { displaySeverity, type Severity } from '../domain/verdict'
import { PDF_MIME_TYPE, readPdfPages, removeFile, sourceDocumentPath, storeFile } from './claims-documents'
import { EMBEDDING_MODEL, embedTexts } from './claims-embeddings'

/** Source documents and Approved Claims per Brand (#1 stories 13-16). */

export type ClaimsReason =
  | CommonReason
  | 'upload_too_large'
  | 'unsupported_file_type'
  | 'no_extractable_text'
  | 'page_out_of_range'
  | 'unreadable_pdf'
  | 'upload_failed'
  | 'embedding_unavailable'
  | 'approved_claim_retired'
  | CheckerFailure

export const MAX_SOURCE_DOCUMENT_BYTES = 25 * 1024 * 1024
export const MAX_AD_TEXT_LENGTH = 5_000
/** vector_top_k searches the whole index; Brand and status filters apply after, so it fetches a wider pool. */
const VECTOR_SEARCH_POOL = 100

export const SOURCE_DOCUMENT_KINDS = [
  'prescribing_information',
  'study',
  'safety_information',
  'other',
] as const

export const uploadSourceDocumentInput = z.object({
  brandId: z.string(),
  title: z.string().trim().min(1),
  kind: z.enum(SOURCE_DOCUMENT_KINDS),
  file: z.instanceof(File),
})
export async function uploadSourceDocument(
  actor: Actor,
  input: z.infer<typeof uploadSourceDocumentInput>,
): Promise<Result<{ sourceDocumentId: string }, ClaimsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  if (input.file.size > MAX_SOURCE_DOCUMENT_BYTES) return err('upload_too_large')
  if (!(await getBrand(actor.organizationId, input.brandId))) return err('not_found')
  const bytes = new Uint8Array(await input.file.arrayBuffer())
  const pdf = await readPdfPages(bytes)
  if (!pdf.ok) return pdf
  const sourceDocumentId = crypto.randomUUID()
  const stored = { organizationId: actor.organizationId, sourceDocumentId }
  const filePath = sourceDocumentPath(stored)
  try {
    await storeFile(stored, bytes)
    await db.transaction(async (tx) => {
      await tx.insert(sourceDocuments).values({
        id: sourceDocumentId,
        organizationId: actor.organizationId,
        brandId: input.brandId,
        title: input.title,
        kind: input.kind,
        filePath,
        mimeType: PDF_MIME_TYPE,
        sizeBytes: bytes.byteLength,
        textStatus: 'extracted',
        uploadedById: actor.userId,
      })
      await tx
        .insert(sourceDocumentPages)
        .values(pdf.value.pages.map((text, index) => ({ sourceDocumentId, pageNumber: index + 1, text })))
      await tx.insert(auditLog).values(
        audit(actor, 'source_document.uploaded', 'source_document', sourceDocumentId, {
          brandId: input.brandId,
          title: input.title,
          pages: pdf.value.pages.length,
        }),
      )
    })
  } catch {
    await removeFile(stored)
    return err('upload_failed')
  }
  return ok({ sourceDocumentId })
}

export const createApprovedClaimInput = z.object({
  brandId: z.string(),
  text: z.string().trim().min(1),
  sourceDocumentId: z.string(),
  sourcePage: z.number().int().positive(),
})
export async function createApprovedClaim(
  actor: Actor,
  input: z.infer<typeof createApprovedClaimInput>,
): Promise<Result<{ approvedClaimId: string }, ClaimsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const prepared = await prepareApprovedClaim(actor, input)
  if (!prepared.ok) return prepared
  const approvedClaimId = await db.transaction(async (tx) => {
    const id = await insertApprovedClaim(tx, actor, input, prepared.value.embedding)
    await tx
      .insert(auditLog)
      .values(audit(actor, 'approved_claim.created', 'approved_claim', id, { ...input }))
    return id
  })
  return ok({ approvedClaimId })
}

/**
 * Editing never changes an Approved Claim in place: the old one is retired and a new one supersedes it,
 * so past Checks keep pointing at the wording they matched.
 */
export const updateApprovedClaimInput = z.object({
  approvedClaimId: z.string(),
  text: z.string().trim().min(1),
  sourceDocumentId: z.string(),
  sourcePage: z.number().int().positive(),
})
export async function updateApprovedClaim(
  actor: Actor,
  input: z.infer<typeof updateApprovedClaimInput>,
): Promise<Result<{ approvedClaimId: string }, ClaimsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const existing = await getApprovedClaimRow(actor.organizationId, input.approvedClaimId)
  if (!existing) return err('not_found')
  if (existing.status === 'retired') return err('approved_claim_retired')
  const claim = { ...input, brandId: existing.brandId }
  const prepared = await prepareApprovedClaim(actor, claim)
  if (!prepared.ok) return prepared
  const approvedClaimId = await db.transaction(async (tx) => {
    await tx.update(approvedClaims).set({ status: 'retired' }).where(eq(approvedClaims.id, existing.id))
    const id = await insertApprovedClaim(tx, actor, claim, prepared.value.embedding)
    await tx.insert(auditLog).values(
      audit(actor, 'approved_claim.superseded', 'approved_claim', id, {
        ...claim,
        supersedes: existing.id,
      }),
    )
    return id
  })
  return ok({ approvedClaimId })
}

export const retireApprovedClaimInput = z.object({ approvedClaimId: z.string() })
export async function retireApprovedClaim(
  actor: Actor,
  input: z.infer<typeof retireApprovedClaimInput>,
): Promise<Result<{ approvedClaimId: string }, ClaimsReason>> {
  if (actor.role !== 'admin') return err('forbidden_role')
  const existing = await getApprovedClaimRow(actor.organizationId, input.approvedClaimId)
  if (!existing) return err('not_found')
  if (existing.status === 'retired') return err('approved_claim_retired')
  await db.transaction(async (tx) => {
    await tx.update(approvedClaims).set({ status: 'retired' }).where(eq(approvedClaims.id, existing.id))
    await tx
      .insert(auditLog)
      .values(audit(actor, 'approved_claim.retired', 'approved_claim', existing.id, {}))
  })
  return ok({ approvedClaimId: existing.id })
}

export type BrandOption = { id: string; name: string }

export type SourceDocumentSummary = {
  id: string
  title: string
  kind: (typeof SOURCE_DOCUMENT_KINDS)[number]
  pageCount: number
  sizeBytes: number
  uploadedByName: string
  uploadedAt: Date
}

export type ApprovedClaimSummary = {
  id: string
  text: string
  sourceDocumentId: string
  sourceDocumentTitle: string
  sourcePage: number
  /** The cited page's extracted text, so a Reviewer can read the evidence. */
  pageText: string
  createdAt: Date
}

/** A Brand's library as the Claims screen shows it. Brands themselves are managed in Settings (#6). */
export type ClaimsLibrary =
  | { status: 'no_brands' }
  | {
      status: 'ready'
      brands: BrandOption[]
      brand: BrandOption
      documents: SourceDocumentSummary[]
      approvedClaims: ApprovedClaimSummary[]
      canEdit: boolean
    }

export const getClaimsLibraryInput = z.object({ brandId: z.string().optional() })
export async function getClaimsLibrary(
  actor: Actor,
  input: z.infer<typeof getClaimsLibraryInput>,
): Promise<Result<ClaimsLibrary, ClaimsReason>> {
  const brandOptions = await db
    .select({ id: brands.id, name: brands.name })
    .from(brands)
    .where(eq(brands.organizationId, actor.organizationId))
    .orderBy(asc(brands.name))
  const brand = brandOptions.find((option) => option.id === input.brandId) ?? brandOptions[0]
  if (!brand) return ok({ status: 'no_brands' })
  const [documents, claims] = await Promise.all([
    getSourceDocumentSummaries(actor.organizationId, brand.id),
    getApprovedClaimSummaries(actor.organizationId, brand.id),
  ])
  return ok({
    status: 'ready',
    brands: brandOptions,
    brand,
    documents,
    approvedClaims: claims,
    canEdit: actor.role === 'admin',
  })
}

/** What a Check needs from this area: the Brand's Approved Claims and vector search over them. */
export type ClaimsForCheck = { claims: NonNullable<CheckInput['claims']>; claimSearch: ClaimSearch }

export async function getClaimsForCheck(
  scope: { organizationId: string },
  input: { brandId: string },
): Promise<ClaimsForCheck> {
  const approved = await getApprovedClaimRefs(scope.organizationId, input.brandId)
  return { claims: { approved }, claimSearch: claimSearchFor(scope.organizationId, input.brandId) }
}

/** A matched Claim raises no Finding; the others carry the Severity the Check would show. */
export type ClaimMatchView = ClaimMatch & {
  finding: { status: 'none' } | { status: 'raised'; severity: Severity; message: string }
}

export type AdClaimsPreview =
  | { status: 'checked'; matches: readonly ClaimMatchView[] }
  | { status: 'skipped'; reason: 'no_claims_library' }

/** Run the claims checker on pasted ad text so an Admin or Reviewer can see which Approved Claim supports each Claim. */
export const previewAdClaimsInput = z.object({
  brandId: z.string(),
  text: z.string().trim().min(1).max(MAX_AD_TEXT_LENGTH),
})
export async function previewAdClaims(
  actor: Actor,
  input: z.infer<typeof previewAdClaimsInput>,
): Promise<Result<AdClaimsPreview, ClaimsReason>> {
  if (!(await getBrand(actor.organizationId, input.brandId))) return err('not_found')
  const context = await getClaimsForCheck(actor, input)
  const outcome = await matchClaims(previewCheckInput(input.text, context.claims), {
    model: checkerModel,
    claimSearch: context.claimSearch,
  })
  switch (outcome.status) {
    case 'ran':
      return ok({ status: 'checked', matches: outcome.matches.map(withFinding) })
    case 'skipped':
      return ok({ status: 'skipped', reason: outcome.reason })
    case 'failed':
      return err(outcome.reason)
  }
}

function withFinding(match: ClaimMatch): ClaimMatchView {
  const [draft] = claimFindings([match], [])
  if (!draft) return { ...match, finding: { status: 'none' } }
  const severity = displaySeverity(draft.severity, draft.confidence)
  return { ...match, finding: { status: 'raised', severity, message: draft.message } }
}

const checkerModel: StructuredModel = {
  generateStructured: (task, schema, input) => generateStructured(task, schema, input),
}

/** A pasted ad text checked as one Meta primary-text field, with nothing else to check against. */
function previewCheckInput(text: string, claims: ClaimsForCheck['claims']): CheckInput {
  return {
    adVersion: {
      id: 'claims-preview',
      channel: 'meta',
      fields: { primary_text: text },
      imageText: { status: 'none' },
    },
    destination: { status: 'not_provided' },
    productProfile: { facts: {}, missing: [] },
    rules: [],
    rulePacks: [],
    policyFlags: {},
    claims,
  }
}

function claimSearchFor(organizationId: string, brandId: string): ClaimSearch {
  return {
    async findSimilar(texts, limit) {
      const vectors = await embedTexts(texts)
      if (!vectors.ok) return vectors
      try {
        return ok(
          await Promise.all(
            vectors.value.map((vector) => getNearestApprovedClaims(organizationId, brandId, vector, limit)),
          ),
        )
      } catch {
        return err('vector_search_failed')
      }
    },
  }
}

type NearestRow = {
  id: string
  text: string
  source_document_id: string
  source_page: number
  source_document_title: string
  distance: number
}

async function getNearestApprovedClaims(
  organizationId: string,
  brandId: string,
  vector: readonly number[],
  limit: number,
): Promise<ClaimCandidate[]> {
  const query = JSON.stringify(vector)
  const rows = await db.all<NearestRow>(sql`
    select c.id, c.text, c.source_document_id, c.source_page, d.title as source_document_title,
      vector_distance_cos(e.embedding, vector32(${query})) as distance
    from vector_top_k('approved_claim_embeddings_vector', vector32(${query}), ${VECTOR_SEARCH_POOL}) as top
    join approved_claim_embeddings e on e.rowid = top.id
    join approved_claims c on c.id = e.approved_claim_id
    join source_documents d on d.id = c.source_document_id
    where c.organization_id = ${organizationId} and c.brand_id = ${brandId} and c.status = 'active'
    order by distance
    limit ${limit}`)
  return rows.map((row) => ({
    approvedClaim: {
      id: row.id,
      text: row.text,
      sourceDocumentId: row.source_document_id,
      sourcePage: row.source_page,
      sourceDocumentTitle: row.source_document_title,
    },
    similarity: 1 - row.distance,
  }))
}

type ApprovedClaimDraft = { brandId: string; text: string; sourceDocumentId: string; sourcePage: number }

/** Validate the cited document and page, then embed the text. Runs before any write. */
async function prepareApprovedClaim(
  actor: Actor,
  claim: ApprovedClaimDraft,
): Promise<Result<{ embedding: number[] }, ClaimsReason>> {
  const pageCount = await getSourceDocumentPageCount(
    actor.organizationId,
    claim.brandId,
    claim.sourceDocumentId,
  )
  if (pageCount === 0) return err('not_found')
  if (claim.sourcePage > pageCount) return err('page_out_of_range')
  const vectors = await embedTexts([claim.text])
  if (!vectors.ok) return vectors
  return ok({ embedding: vectors.value[0]! })
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function insertApprovedClaim(
  tx: Transaction,
  actor: Actor,
  claim: ApprovedClaimDraft,
  embedding: number[],
): Promise<string> {
  const approvedClaimId = crypto.randomUUID()
  await tx.insert(approvedClaims).values({
    id: approvedClaimId,
    organizationId: actor.organizationId,
    brandId: claim.brandId,
    text: claim.text,
    sourceDocumentId: claim.sourceDocumentId,
    sourcePage: claim.sourcePage,
    createdById: actor.userId,
  })
  await tx.insert(approvedClaimEmbeddings).values({ approvedClaimId, model: EMBEDDING_MODEL, embedding })
  return approvedClaimId
}

function audit(
  actor: Actor,
  action: string,
  subjectType: string,
  subjectId: string,
  details: Record<string, unknown>,
): typeof auditLog.$inferInsert {
  return {
    organizationId: actor.organizationId,
    actorKind: 'member',
    actorId: actor.userId,
    action,
    subjectType,
    subjectId,
    details,
  }
}

async function getBrand(organizationId: string, brandId: string) {
  const rows = await db
    .select({ id: brands.id })
    .from(brands)
    .where(and(eq(brands.id, brandId), eq(brands.organizationId, organizationId)))
  return rows[0]
}

async function getApprovedClaimRow(organizationId: string, approvedClaimId: string) {
  const rows = await db
    .select({ id: approvedClaims.id, brandId: approvedClaims.brandId, status: approvedClaims.status })
    .from(approvedClaims)
    .where(and(eq(approvedClaims.id, approvedClaimId), eq(approvedClaims.organizationId, organizationId)))
  return rows[0]
}

/** 0 when the document is missing or belongs to another Brand or Organization. */
async function getSourceDocumentPageCount(organizationId: string, brandId: string, sourceDocumentId: string) {
  const rows = await db
    .select({ pages: count(sourceDocumentPages.id) })
    .from(sourceDocuments)
    .innerJoin(sourceDocumentPages, eq(sourceDocumentPages.sourceDocumentId, sourceDocuments.id))
    .where(
      and(
        eq(sourceDocuments.id, sourceDocumentId),
        eq(sourceDocuments.brandId, brandId),
        eq(sourceDocuments.organizationId, organizationId),
      ),
    )
  return rows[0]?.pages ?? 0
}

async function getSourceDocumentSummaries(
  organizationId: string,
  brandId: string,
): Promise<SourceDocumentSummary[]> {
  return db
    .select({
      id: sourceDocuments.id,
      title: sourceDocuments.title,
      kind: sourceDocuments.kind,
      pageCount: count(sourceDocumentPages.id),
      sizeBytes: sourceDocuments.sizeBytes,
      uploadedByName: user.name,
      uploadedAt: sourceDocuments.createdAt,
    })
    .from(sourceDocuments)
    .innerJoin(user, eq(user.id, sourceDocuments.uploadedById))
    .leftJoin(sourceDocumentPages, eq(sourceDocumentPages.sourceDocumentId, sourceDocuments.id))
    .where(and(eq(sourceDocuments.organizationId, organizationId), eq(sourceDocuments.brandId, brandId)))
    .groupBy(sourceDocuments.id)
    .orderBy(desc(sourceDocuments.createdAt))
}

async function getApprovedClaimSummaries(
  organizationId: string,
  brandId: string,
): Promise<ApprovedClaimSummary[]> {
  const rows = await db
    .select({
      id: approvedClaims.id,
      text: approvedClaims.text,
      sourceDocumentId: approvedClaims.sourceDocumentId,
      sourceDocumentTitle: sourceDocuments.title,
      sourcePage: approvedClaims.sourcePage,
      pageText: sourceDocumentPages.text,
      createdAt: approvedClaims.createdAt,
    })
    .from(approvedClaims)
    .innerJoin(sourceDocuments, eq(sourceDocuments.id, approvedClaims.sourceDocumentId))
    .leftJoin(
      sourceDocumentPages,
      and(
        eq(sourceDocumentPages.sourceDocumentId, approvedClaims.sourceDocumentId),
        eq(sourceDocumentPages.pageNumber, approvedClaims.sourcePage),
      ),
    )
    .where(activeClaimsOf(organizationId, brandId))
    .orderBy(desc(approvedClaims.createdAt))
  return rows.map((row) => ({ ...row, pageText: row.pageText ?? '' }))
}

async function getApprovedClaimRefs(organizationId: string, brandId: string): Promise<ApprovedClaimRef[]> {
  return db
    .select({
      id: approvedClaims.id,
      text: approvedClaims.text,
      sourceDocumentId: approvedClaims.sourceDocumentId,
      sourcePage: approvedClaims.sourcePage,
      sourceDocumentTitle: sourceDocuments.title,
    })
    .from(approvedClaims)
    .innerJoin(sourceDocuments, eq(sourceDocuments.id, approvedClaims.sourceDocumentId))
    .where(activeClaimsOf(organizationId, brandId))
}

function activeClaimsOf(organizationId: string, brandId: string) {
  return and(
    eq(approvedClaims.organizationId, organizationId),
    eq(approvedClaims.brandId, brandId),
    eq(approvedClaims.status, 'active'),
  )
}
