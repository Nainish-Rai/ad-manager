import { migrate } from 'drizzle-orm/libsql/migrator'
import path from 'node:path'

import { db } from './client'

/** Apply pending migrations. Runs once when the Node server starts (see src/instrumentation.ts). */
export async function migrateDatabase(): Promise<void> {
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'src/server/db/migrations') })
}
