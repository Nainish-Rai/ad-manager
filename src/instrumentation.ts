/** Runs once when the Node server starts: bring the local SQLite database up to the latest migration. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { migrateDatabase } = await import('./server/db/migrate')
  await migrateDatabase()
  // Opt-in daily regulatory ingest (#13); off unless REGULATORY_INGEST_SCHEDULE=daily.
  if (process.env.REGULATORY_INGEST_SCHEDULE === 'daily')
    (await import('./server/regulatory')).startDailyIngestScheduler()
}
