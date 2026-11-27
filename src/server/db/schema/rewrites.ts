import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { adVersions } from './ads'
import { organization } from './auth'
import { findings } from './checks'
import { createdAt, id } from './columns'

const REWRITE_STATES = ['suggested', 'applied'] as const

/**
 * A suggested replacement for the span behind a Finding (#12), already re-checked to add no new Findings.
 * Suggestions belong to the Ad Version they were made for; applying one creates the next Ad Version.
 */
export const rewrites = sqliteTable('rewrites', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  findingId: text('finding_id')
    .notNull()
    .references(() => findings.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  field: text('field').notNull(),
  spanStart: integer('span_start').notNull(),
  spanEnd: integer('span_end').notNull(),
  originalText: text('original_text').notNull(),
  text: text('text').notNull(),
  state: text('state', { enum: REWRITE_STATES }).notNull().default('suggested'),
  /** The Ad Version applying this Rewrite created. */
  appliedAdVersionId: text('applied_ad_version_id').references(() => adVersions.id),
  createdAt: createdAt(),
})
