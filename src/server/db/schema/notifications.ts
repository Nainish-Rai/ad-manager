import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { organization } from './auth'
import { createdAt, id, updatedAt } from './columns'

/**
 * Owned by #21. The inbox itself is the `notifications` table (audit.ts); these tables let it be derived
 * from the audit log exactly once and record which digest periods were already decided.
 */

/** How far each Organization's audit log has been turned into notifications (an audit_log rowid). */
export const notificationCursors = sqliteTable('notification_cursors', {
  organizationId: text('organization_id')
    .primaryKey()
    .references(() => organization.id),
  auditRowId: integer('audit_row_id').notNull().default(0),
  updatedAt: updatedAt(),
})

export const DIGEST_KINDS = ['daily_digest', 'weekly_summary'] as const
export const DIGEST_OUTCOMES = ['sent', 'no_matches', 'covered_by_daily'] as const

/**
 * One decided digest period per Organization: a UTC day (`2026-11-27`) for the daily digest or an ISO week
 * (`2026-W48`) for the weekly summary. The unique key makes deciding a period twice a no-op.
 */
export const digestRuns = sqliteTable(
  'digest_runs',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    kind: text('kind', { enum: DIGEST_KINDS }).notNull(),
    periodKey: text('period_key').notNull(),
    outcome: text('outcome', { enum: DIGEST_OUTCOMES }).notNull(),
    /** Regulatory Updates stored in the period, and how many of them match the Organization's Ads. */
    updateCount: integer('update_count').notNull().default(0),
    matchCount: integer('match_count').notNull().default(0),
    recipientCount: integer('recipient_count').notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('digest_runs_period').on(table.organizationId, table.kind, table.periodKey)],
)
