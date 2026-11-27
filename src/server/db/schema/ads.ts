import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { AD_STATES } from '../../domain/states'
import { organization, user } from './auth'
import { brands } from './brands'
import { createdAt, id, updatedAt } from './columns'

export const CHANNELS = ['meta', 'google_search'] as const

export const briefs = sqliteTable('briefs', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  brandId: text('brand_id')
    .notNull()
    .references(() => brands.id),
  audience: text('audience').notNull(),
  angle: text('angle').notNull(),
  channel: text('channel', { enum: CHANNELS }).notNull(),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
})

/** An Ad. Its lifecycle state follows its current Ad Version; Variants share a Brief. */
export const ads = sqliteTable('ads', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  brandId: text('brand_id')
    .notNull()
    .references(() => brands.id),
  briefId: text('brief_id').references(() => briefs.id),
  channel: text('channel', { enum: CHANNELS }).notNull(),
  state: text('state', { enum: AD_STATES }).notNull().default('draft'),
  currentVersionNumber: integer('current_version_number').notNull().default(1),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** An immutable snapshot of an Ad. Any edit inserts a new row; rows are never updated. */
export const adVersions = sqliteTable(
  'ad_versions',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    adId: text('ad_id')
      .notNull()
      .references(() => ads.id),
    versionNumber: integer('version_number').notNull(),
    origin: text('origin', { enum: ['manual', 'generated', 'rewrite'] }).notNull(),
    fields: text('fields', { mode: 'json' }).$type<Record<string, string>>().notNull(),
    imagePath: text('image_path'),
    destinationUrl: text('destination_url'),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('ad_versions_ad_version').on(table.adId, table.versionNumber)],
)
