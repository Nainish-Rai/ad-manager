import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { user } from './auth'
import { createdAt, id, updatedAt } from './columns'

export const EVAL_EXAMPLE_ORIGINS = ['letter_quote', 'compliant_rewrite'] as const
export const EVAL_LABELS = ['violative', 'compliant'] as const
export const PRELABEL_STATES = ['pending', 'running', 'labeled', 'failed'] as const
export const EVAL_REVIEW_STATES = ['unreviewed', 'accepted', 'fixed', 'rejected'] as const
export const OWNER_QUEUE_REASONS = ['random_sample', 'low_confidence', 'compliant_counterpart'] as const

/**
 * One example in the labeled eval set (#25): a claim quoted in an FDA letter, or an AI rewrite of one that should
 * be compliant. The AI pre-label and the reviewed label sit side by side; only accepted or fixed rows are exported.
 * Severity and Layer are empty strings on a compliant label.
 */
export const evalExamples = sqliteTable('eval_examples', {
  id: id(),
  /** `letter_quote:<letter dedupe key>:<quote hash>` or `compliant_rewrite:<counterpart id>`; re-filling is a no-op. */
  dedupeKey: text('dedupe_key').notNull().unique(),
  origin: text('origin', { enum: EVAL_EXAMPLE_ORIGINS }).notNull(),
  text: text('text').notNull(),
  /** The violative example a compliant rewrite was made from. */
  counterpartOfId: text('counterpart_of_id'),
  letterDedupeKey: text('letter_dedupe_key').notNull(),
  letterUrl: text('letter_url').notNull(),
  letterCompany: text('letter_company').notNull(),
  letterIssuedOn: text('letter_issued_on').notNull(),
  /** The violation types the letter itself cited for the quote. */
  letterViolationTypes: text('letter_violation_types', { mode: 'json' }).$type<string[]>().notNull(),
  prelabelState: text('prelabel_state', { enum: PRELABEL_STATES }).notNull().default('pending'),
  prelabelFailure: text('prelabel_failure'),
  aiLabel: text('ai_label', { enum: EVAL_LABELS }).notNull(),
  aiViolationType: text('ai_violation_type').notNull().default(''),
  aiSeverity: text('ai_severity').notNull().default(''),
  aiLayer: text('ai_layer').notNull().default(''),
  aiConfidence: real('ai_confidence').notNull().default(0),
  aiRationale: text('ai_rationale').notNull().default(''),
  aiModel: text('ai_model').notNull().default(''),
  reviewState: text('review_state', { enum: EVAL_REVIEW_STATES }).notNull().default('unreviewed'),
  label: text('label', { enum: EVAL_LABELS }),
  violationType: text('violation_type').notNull().default(''),
  severity: text('severity').notNull().default(''),
  layer: text('layer').notNull().default(''),
  reviewNote: text('review_note').notNull().default(''),
  /** Accepted one by one, or accepted with the rest of the unqueued AI labels. */
  reviewKind: text('review_kind', { enum: ['individual', 'bulk'] }),
  reviewedById: text('reviewed_by_id').references(() => user.id),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }),
  ownerQueueReason: text('owner_queue_reason', { enum: OWNER_QUEUE_REASONS }),
  /** Optimistic concurrency: every review sends the version it saw. */
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})
