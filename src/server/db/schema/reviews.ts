import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { adVersions } from './ads'
import { organization, user } from './auth'
import { createdAt, id } from './columns'

/** A Reviewer's decision on exactly one Ad Version, with a re-authenticated signature on approval. */
export const reviews = sqliteTable('reviews', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  reviewerId: text('reviewer_id')
    .notNull()
    .references(() => user.id),
  state: text('state', { enum: ['pending', 'approved', 'changes_requested', 'rejected', 'void'] })
    .notNull()
    .default('pending'),
  comment: text('comment'),
  signatureMeaning: text('signature_meaning'),
  signedAt: integer('signed_at', { mode: 'timestamp_ms' }),
  reauthenticatedAt: integer('reauthenticated_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})
