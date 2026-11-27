import { sql } from 'drizzle-orm'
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

export const REGULATORY_UPDATE_FAILURES = [
  'parse_failed',
  'no_extractable_text',
  'extraction_failed',
] as const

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
  /** Ad wording the update targets, from the AI summary; matched against an Organization's Ads (#13). */
  keyPhrases: text('key_phrases', { mode: 'json' }).$type<string[]>(),
  /** Companies and products the update names, from the AI summary; used to cluster sources (#13). */
  subjects: text('subjects', { mode: 'json' }).$type<string[]>(),
  /** The first-seen update this one repeats from another source. Clustered updates show under it (#13). */
  clusterOfId: text('cluster_of_id'),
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
  /** Why our operator rejected the change (#18). */
  decisionReason: text('decision_reason'),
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

export const INGEST_RUN_STATES = [
  'running',
  'completed',
  'completed_with_failures',
  'failed',
  'interrupted',
] as const
export const INGEST_TRIGGERS = ['manual', 'schedule', 'script'] as const

/** What one feed did in an ingest run. Stored as JSON on the run. */
export type IngestFeedReport = {
  feed: string
  source: (typeof REGULATORY_SOURCES)[number]
  outcome:
    | {
        status: 'ok'
        listed: number
        added: number
        duplicates: number
        failed: number
        notModified: boolean
      }
    | { status: 'failed'; reason: 'source_unreachable' | 'source_format_changed' }
}

/** One run of the daily ingest over every regulatory source (#13). */
export const regulatoryIngestRuns = sqliteTable('regulatory_ingest_runs', {
  id: id(),
  trigger: text('trigger', { enum: INGEST_TRIGGERS }).notNull(),
  state: text('state', { enum: INGEST_RUN_STATES }).notNull().default('running'),
  feeds: text('feeds', { mode: 'json' }).$type<IngestFeedReport[]>().notNull().default([]),
  summarized: integer('summarized').notNull().default(0),
  summaryFailures: integer('summary_failures').notNull().default(0),
  clustered: integer('clustered').notNull().default(0),
  requestedById: text('requested_by_id').references(() => user.id),
  startedAt: integer('started_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
})

/** HTTP validators per feed URL, so the next run can ask "changed since?" (conditional GET). */
export const regulatoryFeedValidators = sqliteTable('regulatory_feed_validators', {
  url: text('url').primaryKey(),
  etag: text('etag'),
  lastModified: text('last_modified'),
  checkedAt: integer('checked_at', { mode: 'timestamp_ms' }).notNull(),
})
