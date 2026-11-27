import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { organization, user } from './auth'
import { createdAt, id } from './columns'

/** Append-only: rows are inserted, never updated or deleted. Who, what, when and why. */
export const auditLog = sqliteTable('audit_log', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  actorKind: text('actor_kind', { enum: ['member', 'system'] }).notNull(),
  actorId: text('actor_id').references(() => user.id),
  action: text('action').notNull(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  details: text('details', { mode: 'json' }).$type<Record<string, unknown>>(),
  createdAt: createdAt(),
})

export const HABIT_EVENTS = [
  'first_finding_seen',
  'product_profile_confirmed',
  'reviewer_invited',
  'quick_check_run',
] as const

export const habitEvents = sqliteTable('habit_events', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  userId: text('user_id')
    .notNull()
    .references(() => user.id),
  event: text('event', { enum: HABIT_EVENTS }).notNull(),
  createdAt: createdAt(),
})

export const notifications = sqliteTable('notifications', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  userId: text('user_id')
    .notNull()
    .references(() => user.id),
  kind: text('kind', {
    enum: [
      'review_requested',
      'needs_re_review',
      'daily_digest',
      'weekly_summary',
      // Added by #21: decisions told to the Ad Version's author.
      'changes_requested',
      'approved',
    ],
  }).notNull(),
  payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  readAt: integer('read_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})
