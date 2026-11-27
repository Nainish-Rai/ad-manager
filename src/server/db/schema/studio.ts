import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { ads, briefs } from './ads'
import { organization, user } from './auth'
import { createdAt, id, updatedAt } from './columns'

export const VARIANT_RUN_STATES = ['queued', 'running', 'done', 'failed'] as const
export const VARIANT_STATES = ['drafting', 'checking', 'done', 'done_with_findings', 'failed'] as const
/** Whether the Brand had Approved Claims when the run started; without them Variants carry no health claims. */
export const CLAIMS_MODES = ['approved_claims', 'no_claims'] as const

/**
 * One generation of Variants from a Brief (#17). The run and each Variant's status are stored, so the
 * Marketer can leave the Studio while the run continues and find the result when they come back.
 */
export const variantRuns = sqliteTable('variant_runs', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  briefId: text('brief_id')
    .notNull()
    .references(() => briefs.id),
  state: text('state', { enum: VARIANT_RUN_STATES }).notNull().default('queued'),
  claimsMode: text('claims_mode', { enum: CLAIMS_MODES }).notNull(),
  /** The Reason a failed run stopped, such as the model being unavailable. */
  failureReason: text('failure_reason'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  startedAt: integer('started_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** One Variant of a run: its copy, the round of Check → rewrite it is in, and its last Check result. */
export const variants = sqliteTable(
  'variants',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    runId: text('run_id')
      .notNull()
      .references(() => variantRuns.id),
    position: integer('position').notNull(),
    state: text('state', { enum: VARIANT_STATES }).notNull().default('drafting'),
    round: integer('round').notNull().default(0),
    fields: text('fields', { mode: 'json' }).$type<Record<string, string>>(),
    /** The last Check of the Variant's copy: Verdict per Layer, Findings and coverage. */
    checkResult: text('check_result', { mode: 'json' }).$type<unknown>(),
    failureReason: text('failure_reason'),
    /** The Ad this Variant was saved as. */
    adId: text('ad_id').references(() => ads.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('variants_run_position').on(table.runId, table.position)],
)
