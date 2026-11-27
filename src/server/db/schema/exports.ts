import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { adVersions } from './ads'
import { organization, user } from './auth'
import { createdAt, id } from './columns'

/** Every export of an Approved Ad Version is logged here, including denied attempts. */
export const exports = sqliteTable('exports', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  kind: text('kind', { enum: ['field_copy', 'zip'] }).notNull(),
  state: text('state', { enum: ['ready', 'generating', 'downloaded', 'denied'] }).notNull(),
  requestedById: text('requested_by_id')
    .notNull()
    .references(() => user.id),
  filePath: text('file_path'),
  createdAt: createdAt(),
})
