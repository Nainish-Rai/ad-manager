import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { ads, adVersions } from './ads'
import { user } from './auth'
import { createdAt, id } from './columns'
import { regulatoryUpdates, ruleChanges } from './regulatory'
import { rulePacks } from './rules'

export const RULE_CHANGE_DRAFT_STATES = ['drafting', 'drafted', 'no_changes', 'failed'] as const
export const RULE_CHANGE_DRAFT_FAILURES = [
  'ai_not_configured',
  'ai_auth_failed',
  'ai_rate_limited',
  'ai_timeout',
  'ai_unavailable',
  'ai_invalid_output',
  'no_text',
] as const

/** The latest attempt to draft Rule changes from one Regulatory Update (#18). One row per update. */
export const ruleChangeDrafts = sqliteTable('rule_change_drafts', {
  id: id(),
  regulatoryUpdateId: text('regulatory_update_id')
    .notNull()
    .unique()
    .references(() => regulatoryUpdates.id),
  state: text('state', { enum: RULE_CHANGE_DRAFT_STATES }).notNull(),
  failure: text('failure', { enum: RULE_CHANGE_DRAFT_FAILURES }),
  drafted: integer('drafted').notNull().default(0),
  requestedById: text('requested_by_id').references(() => user.id),
  startedAt: integer('started_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
})

export const RECHECK_RUN_STATES = ['running', 'completed', 'completed_with_failures', 'failed'] as const
export const RECHECK_TRIGGERS = ['rule_change', 'policy_flag'] as const

/** One re-check of every Approved Ad after a Rule Pack bump. One run per Rule Pack version. */
export const recheckRuns = sqliteTable('recheck_runs', {
  id: id(),
  rulePackId: text('rule_pack_id')
    .notNull()
    .unique()
    .references(() => rulePacks.id),
  trigger: text('trigger', { enum: RECHECK_TRIGGERS }).notNull(),
  ruleChangeId: text('rule_change_id').references(() => ruleChanges.id),
  /** Rule codes the bump changed; a Finding on any other Rule is not counted as new. Empty means all Rules. */
  changedRuleCodes: text('changed_rule_codes', { mode: 'json' }).$type<string[]>().notNull().default([]),
  state: text('state', { enum: RECHECK_RUN_STATES }).notNull().default('running'),
  startedAt: integer('started_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
})

export const RECHECK_ITEM_OUTCOMES = ['pending', 'unchanged', 'flagged', 'failed', 'skipped'] as const

/** One Approved Ad Version in a re-check run. Unique per Ad Version and Rule Pack version (idempotency). */
export const recheckItems = sqliteTable(
  'recheck_items',
  {
    id: id(),
    runId: text('run_id')
      .notNull()
      .references(() => recheckRuns.id),
    rulePackId: text('rule_pack_id')
      .notNull()
      .references(() => rulePacks.id),
    adId: text('ad_id')
      .notNull()
      .references(() => ads.id),
    adVersionId: text('ad_version_id')
      .notNull()
      .references(() => adVersions.id),
    outcome: text('outcome', { enum: RECHECK_ITEM_OUTCOMES }).notNull().default('pending'),
    /** The new Findings that moved the Ad to Needs re-review: Rule code and the matched text. */
    newFindings: text('new_findings', { mode: 'json' })
      .$type<{ ruleCode: string; text: string }[]>()
      .notNull()
      .default([]),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('recheck_items_version_pack').on(table.adVersionId, table.rulePackId)],
)
