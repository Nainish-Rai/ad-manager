import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { LAYERS, SEVERITIES } from '../../domain/verdict'
import { VIOLATION_TYPES } from '../../domain/violation-types'
import { organization, user } from './auth'
import { createdAt, id, updatedAt } from './columns'

export const AUTHORITIES = ['fda', 'ftc', 'meta', 'google'] as const

/** A versioned bundle of Rules from one authority. Approving a Rule change inserts the next version. */
export const rulePacks = sqliteTable(
  'rule_packs',
  {
    id: id(),
    authority: text('authority', { enum: AUTHORITIES }).notNull(),
    name: text('name').notNull(),
    version: integer('version').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('rule_packs_authority_version').on(table.authority, table.version)],
)

export const rules = sqliteTable('rules', {
  id: id(),
  rulePackId: text('rule_pack_id')
    .notNull()
    .references(() => rulePacks.id),
  code: text('code').notNull(),
  layer: text('layer', { enum: LAYERS }).notNull(),
  title: text('title').notNull(),
  sourceText: text('source_text').notNull(),
  sourceUrl: text('source_url').notNull(),
  effectiveDate: text('effective_date').notNull(),
  defaultSeverity: text('default_severity', { enum: SEVERITIES }).notNull(),
  /** Rule-specific checker configuration: lexicon patterns, Product Profile conditions. */
  data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
})

/** A published enforcement action that cited wording a Rule targets. */
export const precedents = sqliteTable('precedents', {
  id: id(),
  ruleId: text('rule_id').references(() => rules.id),
  regulatoryUpdateId: text('regulatory_update_id'),
  kind: text('kind', { enum: ['warning_letter', 'untitled_letter', 'ftc_action'] }).notNull(),
  company: text('company').notNull(),
  issuedOn: text('issued_on').notNull(),
  url: text('url').notNull(),
  quotedText: text('quoted_text').notNull(),
  violationType: text('violation_type', { enum: VIOLATION_TYPES }),
  product: text('product'),
  citedRegulation: text('cited_regulation'),
  createdAt: createdAt(),
})

/** A switch on a Rule Pack reflecting a pending or final rule change. Changed only by our team. */
export const policyFlags = sqliteTable(
  'policy_flags',
  {
    id: id(),
    rulePackId: text('rule_pack_id')
      .notNull()
      .references(() => rulePacks.id),
    key: text('key').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
    description: text('description').notNull(),
    updatedById: text('updated_by_id').references(() => user.id),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('policy_flags_pack_key').on(table.rulePackId, table.key)],
)

/** Which authorities' Rule Packs an Organization checks against (Admin's Rule Pack selection). */
export const organizationRulePacks = sqliteTable(
  'organization_rule_packs',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    authority: text('authority', { enum: AUTHORITIES }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('organization_rule_packs_org_authority').on(table.organizationId, table.authority)],
)
