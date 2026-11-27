/** Runs once when the Node server starts: bring the local SQLite database up to the latest migration. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { migrateDatabase } = await import('./server/db/migrate')
  await migrateDatabase()
}
