import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { organization, user } from './auth'
import { createdAt, id, updatedAt } from './columns'

export const brands = sqliteTable('brands', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  name: text('name').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** The facts Rules depend on. Unconfirmed facts stay empty; `status` says whether the profile is complete. */
export const productProfiles = sqliteTable('product_profiles', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  brandId: text('brand_id')
    .notNull()
    .unique()
    .references(() => brands.id),
  status: text('status', { enum: ['incomplete', 'complete'] })
    .notNull()
    .default('incomplete'),
  prescription: integer('prescription', { mode: 'boolean' }),
  compounded: integer('compounded', { mode: 'boolean' }),
  compoundingPharmacy: text('compounding_pharmacy'),
  activeIngredient: text('active_ingredient'),
  relatedBrandNameDrug: text('related_brand_name_drug'),
  certificationStatus: text('certification_status', { enum: ['none', 'pending', 'certified'] }),
  requiredDisclosures: text('required_disclosures', { mode: 'json' }).$type<string[]>(),
  safetyInformation: text('safety_information'),
  /** Optimistic concurrency: every update sends the version it read. */
  version: integer('version').notNull().default(1),
  confirmedAt: integer('confirmed_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const sourceDocuments = sqliteTable('source_documents', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  brandId: text('brand_id')
    .notNull()
    .references(() => brands.id),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['prescribing_information', 'study', 'safety_information', 'other'] }).notNull(),
  filePath: text('file_path').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  textStatus: text('text_status', { enum: ['pending', 'extracted', 'no_text'] })
    .notNull()
    .default('pending'),
  uploadedById: text('uploaded_by_id')
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
})

export const approvedClaims = sqliteTable('approved_claims', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  brandId: text('brand_id')
    .notNull()
    .references(() => brands.id),
  text: text('text').notNull(),
  sourceDocumentId: text('source_document_id')
    .notNull()
    .references(() => sourceDocuments.id),
  sourcePage: integer('source_page').notNull(),
  status: text('status', { enum: ['active', 'retired'] })
    .notNull()
    .default('active'),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
})
