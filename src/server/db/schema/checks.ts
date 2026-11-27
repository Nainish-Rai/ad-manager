import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { LAYERS, SEVERITIES } from '../../domain/verdict'
import { adVersions } from './ads'
import { organization, user } from './auth'
import { createdAt, id } from './columns'

const VERDICTS = ['compliant_review_pending', 'non_compliant', 'blocked'] as const
const CHECK_VERDICTS = [...VERDICTS, 'incomplete'] as const
const CHECK_STATES = ['queued', 'running', 'completed', 'completed_with_gaps', 'failed'] as const
const FINDING_STATES = ['open', 'justified', 'dismissed', 'resolved_by_rewrite', 'superseded'] as const

/** One run of the Rules against one Ad Version. Records what it used so results are reproducible. */
export const checks = sqliteTable('checks', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  kind: text('kind', { enum: ['full', 'quick'] }).notNull(),
  state: text('state', { enum: CHECK_STATES }).notNull().default('queued'),
  regulatoryVerdict: text('regulatory_verdict', { enum: VERDICTS }),
  platformVerdict: text('platform_verdict', { enum: VERDICTS }),
  overallVerdict: text('overall_verdict', { enum: CHECK_VERDICTS }),
  coverage: text('coverage', { mode: 'json' }).$type<unknown[]>(),
  rulePackVersions: text('rule_pack_versions', { mode: 'json' }).$type<Record<string, number>>(),
  model: text('model'),
  promptHash: text('prompt_hash'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  startedAt: integer('started_at', { mode: 'timestamp_ms' }),
  completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
})

export const findings = sqliteTable('findings', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  checkId: text('check_id')
    .notNull()
    .references(() => checks.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  ruleId: text('rule_id').notNull(),
  layer: text('layer', { enum: LAYERS }).notNull(),
  severity: text('severity', { enum: SEVERITIES }).notNull(),
  displaySeverity: text('display_severity', { enum: SEVERITIES }).notNull(),
  confidence: real('confidence').notNull(),
  span: text('span', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  citation: text('citation').notNull(),
  message: text('message').notNull(),
  state: text('state', { enum: FINDING_STATES }).notNull().default('open'),
  createdAt: createdAt(),
})

/** A Reviewer marking a Finding as wrong. Feeds the eval set. */
export const dismissals = sqliteTable('dismissals', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  findingId: text('finding_id')
    .notNull()
    .references(() => findings.id),
  reviewerId: text('reviewer_id')
    .notNull()
    .references(() => user.id),
  reason: text('reason').notNull(),
  createdAt: createdAt(),
})

/** A Marketer's reason a Finding doesn't apply, attached when submitting a Non-compliant Ad. */
export const justifications = sqliteTable('justifications', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  findingId: text('finding_id')
    .notNull()
    .references(() => findings.id),
  authorId: text('author_id')
    .notNull()
    .references(() => user.id),
  text: text('text').notNull(),
  createdAt: createdAt(),
})
