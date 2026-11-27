import { desc } from 'drizzle-orm'

import { db } from '../db/client'
import { regulatoryIngestRuns } from '../db/schema'
import { executeIngestRun, startIngestRun } from './ingest'

/**
 * Opt-in daily ingest inside the server process (`REGULATORY_INGEST_SCHEDULE=daily`). Every hour it starts a
 * run when none has started in the last day and it is past the daily hour. Off by default so dev servers and
 * verification runs stay quiet; production-like setups can use cron with `pnpm ingest:regulatory` instead.
 */

const CHECK_EVERY_MS = 60 * 60_000
const MIN_GAP_MS = 23 * 60 * 60_000
/** 07:00 server time: after the Federal Register's 6:00 ET publication on most US servers. */
const DAILY_HOUR = 7
const STARTED = Symbol.for('ad-manager.regulatory-ingest-scheduler')

export function startDailyIngestScheduler(): void {
  const registry = globalThis as typeof globalThis & { [STARTED]?: true }
  // Dev reloads re-run instrumentation; one timer per process.
  if (registry[STARTED]) return
  registry[STARTED] = true
  setInterval(() => void runIfDue(), CHECK_EVERY_MS).unref()
  void runIfDue()
}

async function runIfDue(): Promise<void> {
  const now = new Date()
  if (now.getHours() < DAILY_HOUR) return
  const latest = await db
    .select({ startedAt: regulatoryIngestRuns.startedAt })
    .from(regulatoryIngestRuns)
    .orderBy(desc(regulatoryIngestRuns.startedAt))
    .limit(1)
  if (latest[0] && now.getTime() - latest[0].startedAt.getTime() < MIN_GAP_MS) return
  const started = await startIngestRun('schedule', null)
  if (!started.ok) return
  await executeIngestRun(started.value.runId).catch((error: unknown) =>
    console.error(
      '[regulatory ingest] scheduled run failed:',
      error instanceof Error ? error.message : error,
    ),
  )
}
