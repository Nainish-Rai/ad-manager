import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { createdAt } from './columns'

/** Idempotency keys for side-effecting workflow steps; a re-run step returns its stored result. */
export const workflowSteps = sqliteTable('workflow_steps', {
  idempotencyKey: text('idempotency_key').primaryKey(),
  step: text('step').notNull(),
  result: text('result', { mode: 'json' }).$type<unknown>(),
  createdAt: createdAt(),
})
