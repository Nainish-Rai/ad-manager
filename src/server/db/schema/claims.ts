import { customType, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { approvedClaims, sourceDocuments } from './brands'
import { createdAt, id } from './columns'

/** Dimensions of the local embedding model (see services/claims-embeddings.ts). */
export const APPROVED_CLAIM_EMBEDDING_DIMENSIONS = 384

/** A libSQL F32_BLOB vector column. Values are stored as little-endian float32 bytes. */
const f32Vector = customType<{ data: number[]; driverData: Uint8Array; config: { dimensions: number } }>({
  dataType(config) {
    return `F32_BLOB(${config?.dimensions ?? APPROVED_CLAIM_EMBEDDING_DIMENSIONS})`
  },
  toDriver(value) {
    return new Uint8Array(new Float32Array(value).buffer)
  },
  fromDriver(value) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer)
    return Array.from(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4))
  },
})

/** Text extracted from one page of a source document, so a Reviewer can read the evidence behind a Claim. */
export const sourceDocumentPages = sqliteTable(
  'source_document_pages',
  {
    id: id(),
    sourceDocumentId: text('source_document_id')
      .notNull()
      .references(() => sourceDocuments.id),
    pageNumber: integer('page_number').notNull(),
    text: text('text').notNull(),
  },
  (table) => [
    uniqueIndex('source_document_pages_document_page').on(table.sourceDocumentId, table.pageNumber),
  ],
)

/**
 * One embedding per Approved Claim for libSQL vector search. The vector index
 * (`approved_claim_embeddings_vector`) is created by hand in migration 0003; drizzle-kit can't express it.
 */
export const approvedClaimEmbeddings = sqliteTable('approved_claim_embeddings', {
  approvedClaimId: text('approved_claim_id')
    .primaryKey()
    .references(() => approvedClaims.id),
  model: text('model').notNull(),
  embedding: f32Vector('embedding', { dimensions: APPROVED_CLAIM_EMBEDDING_DIMENSIONS }).notNull(),
  createdAt: createdAt(),
})
