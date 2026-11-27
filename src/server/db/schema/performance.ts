import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { ads, CHANNELS } from './ads'
import { organization, user } from './auth'
import { createdAt, id } from './columns'

/** Why one row of a performance CSV was not counted for any Ad. */
export const UNMATCHED_ROW_OUTCOMES = [
  'no_matching_ad',
  'ambiguous_ad',
  'wrong_platform',
  'invalid_row',
] as const

export type UnmatchedRow = {
  /** 1-based line in the uploaded file, so the Marketer can find it. */
  line: number
  /** The row's Ad name, else its Ad ID. */
  label: string
  outcome: (typeof UNMATCHED_ROW_OUTCOMES)[number]
  /** What failed to parse, for `invalid_row`. */
  problems: readonly string[]
}

/**
 * One uploaded Meta or Google performance CSV (#22): the manual stand-in for a connector's
 * `fetchPerformance`. Kept with its unmatched rows, so the Marketer can see what did not count.
 */
export const performanceImports = sqliteTable('performance_imports', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  platform: text('platform', { enum: CHANNELS }).notNull(),
  fileName: text('file_name').notNull(),
  rowCount: integer('row_count').notNull(),
  matchedRowCount: integer('matched_row_count').notNull(),
  matchedAdCount: integer('matched_ad_count').notNull(),
  /** Platform total rows ("Total: Account"), skipped because they double-count Ads. */
  totalRowCount: integer('total_row_count').notNull(),
  unmatchedRows: text('unmatched_rows', { mode: 'json' }).$type<UnmatchedRow[]>().notNull(),
  /** The reporting period the rows cover, as ISO dates, when the CSV states one. */
  periodFrom: text('period_from'),
  periodTo: text('period_to'),
  createdById: text('created_by_id')
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
})

/** The metrics one import holds for one Ad, summed over its rows. The newest import per Ad is shown. */
export const adPerformance = sqliteTable(
  'ad_performance',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    importId: text('import_id')
      .notNull()
      .references(() => performanceImports.id),
    adId: text('ad_id')
      .notNull()
      .references(() => ads.id),
    impressions: integer('impressions').notNull(),
    clicks: integer('clicks').notNull(),
    spendCents: integer('spend_cents').notNull(),
    /** Google reports fractional conversions. */
    conversions: real('conversions').notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('ad_performance_import_ad').on(table.importId, table.adId)],
)
