import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { organization, user } from './auth'
import { createdAt, id } from './columns'
import { rulePacks } from './rules'

export const REGULATORY_SOURCES = [
  'fda_warning_letters',
  'opdp_untitled_letters',
  'federal_register',
  'fda_rss',
  'ftc_rss',
] as const

const REGULATORY_UPDATE_STATES = [
  'fetched',
  'extracted',
  'drafted_rule_change',
  'approved',
  'rejected',
  'duplicate',
  'parse_failed',
] as const

export const REGULATORY_UPDATE_FAILURES = ['parse_failed', 'no_extractable_text', 'extraction_failed'] as const

/** A new FDA, FTC or platform publication. `dedupeKey` makes re-ingesting the same item a no-op. */
export const regulatoryUpdates = sqliteTable('regulatory_updates', {
  id: id(),
  source: text('source', { enum: REGULATORY_SOURCES }).notNull(),
  sourceId: text('source_id').notNull(),
  dedupeKey: text('dedupe_key').notNull().unique(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  publishedAt: integer('published_at', { mode: 'timestamp_ms' }).notNull(),
  summary: text('summary'),
  rawText: text('raw_text'),
  state: text('state', { enum: REGULATORY_UPDATE_STATES }).notNull().default('fetched'),
  /** Why the last attempt stopped short of `extracted`; the next run retries `fetched` and `parse_failed`. */
  failure: text('failure', { enum: REGULATORY_UPDATE_FAILURES }),
  createdAt: createdAt(),
})

/** An AI-drafted change to a Rule Pack, waiting for our team's approval. */
export const ruleChanges = sqliteTable('rule_changes', {
  id: id(),
  regulatoryUpdateId: text('regulatory_update_id').references(() => regulatoryUpdates.id),
  rulePackId: text('rule_pack_id')
    .notNull()
    .references(() => rulePacks.id),
  kind: text('kind', { enum: ['add_rule', 'change_rule', 'retire_rule', 'set_policy_flag'] }).notNull(),
  proposal: text('proposal', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  state: text('state', { enum: ['pending', 'approved', 'rejected'] })
    .notNull()
    .default('pending'),
  decidedById: text('decided_by_id').references(() => user.id),
  decidedAt: integer('decided_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})

/** Products an Organization watches on the Radar. */
export const radarWatches = sqliteTable('radar_watches', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  topic: text('topic').notNull(),
  createdAt: createdAt(),
})
