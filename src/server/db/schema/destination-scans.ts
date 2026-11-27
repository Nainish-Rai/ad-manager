import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

import { adVersions } from './ads'
import { organization } from './auth'
import { createdAt, id } from './columns'

/** The Destination scan a full Check ran with (#8), so the Ad editor can show it after the Check. */
export const destinationScans = sqliteTable('destination_scans', {
  id: id(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  adVersionId: text('ad_version_id')
    .notNull()
    .references(() => adVersions.id),
  /** A DestinationScan from server/destination. */
  scan: text('scan', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
})
