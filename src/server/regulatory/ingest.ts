import { and, desc, eq, lt } from 'drizzle-orm'

import { db } from '../db/client'
import {
  radarWatches,
  regulatoryIngestRuns,
  type INGEST_TRIGGERS,
  type IngestFeedReport,
  type REGULATORY_SOURCES,
} from '../db/schema'
import { err, ok, type Result } from '../domain/result'
import { draftPendingRuleChanges } from '../rules/drafting'
import { clusterRecentUpdates } from './cluster'
import { ingestFdaSource, type FdaSource } from './sources/fda'
import {
  ingestFederalRegisterDocuments,
  ingestFederalRegisterPublicInspection,
  ingestFederalRegisterWatches,
} from './sources/federal-register'
import { ingestRssFeed, type RssFeed } from './sources/rss'
import type { FeedOutcome } from './sources/types'
import { summarizePendingUpdates } from './summary'

/**
 * The daily ingest: every regulatory feed, then AI summaries, then clustering. Each feed's success or failure
 * is recorded on the run as it finishes, and one feed failing (or throwing) never stops the others.
 */

export type IngestTrigger = (typeof INGEST_TRIGGERS)[number]

/** A run still "running" after this long died with its server; the next run may start. */
export const MAX_RUN_MS = 45 * 60_000
/** Letters are slow (one extraction each) and the daily list rarely grows by more than a few. */
const LETTER_LIMIT_PER_RUN = 10
const LETTER_LOOKBACK_DAYS = 14
const DAY_MS = 86_400_000

type FeedContext = { now: Date }

type Feed = {
  key: string
  source: (typeof REGULATORY_SOURCES)[number]
  label: string
  read: (context: FeedContext) => Promise<FeedOutcome>
}

const FDA_RSS = 'https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds'

const RSS_FEEDS: RssFeed[] = [
  {
    key: 'fda_rss_press_releases',
    source: 'fda_rss',
    label: 'FDA press releases',
    url: `${FDA_RSS}/press-releases/rss.xml`,
  },
  { key: 'fda_rss_drugs', source: 'fda_rss', label: 'FDA drugs', url: `${FDA_RSS}/drugs/rss.xml` },
  { key: 'fda_rss_medwatch', source: 'fda_rss', label: 'FDA MedWatch', url: `${FDA_RSS}/medwatch/rss.xml` },
  {
    key: 'fda_rss_health_fraud',
    source: 'fda_rss',
    label: 'FDA health fraud',
    url: `${FDA_RSS}/health-fraud/rss.xml`,
  },
  {
    key: 'fda_rss_tainted_supplements',
    source: 'fda_rss',
    label: 'FDA tainted supplements',
    url: `${FDA_RSS}/tainted-dietary-supplements/rss.xml`,
  },
  {
    key: 'ftc_rss_consumer_protection',
    source: 'ftc_rss',
    label: 'FTC consumer protection',
    url: 'https://www.ftc.gov/feeds/press-release-consumer-protection.xml',
  },
]

/** Feeds that share a host run one after another (fda.gov throttles); hosts run in parallel. */
const FEED_GROUPS: Feed[][] = [
  [
    {
      key: 'federal_register_documents',
      source: 'federal_register',
      label: 'Federal Register: FDA, FTC, HHS documents',
      read: ({ now }) => ingestFederalRegisterDocuments('federal_register_documents', yesterday(now)),
    },
    {
      key: 'federal_register_public_inspection',
      source: 'federal_register',
      label: 'Federal Register: public inspection',
      read: () => ingestFederalRegisterPublicInspection('federal_register_public_inspection'),
    },
    {
      key: 'federal_register_watches',
      source: 'federal_register',
      label: 'Federal Register: watched RINs and dockets',
      read: async () => ingestFederalRegisterWatches('federal_register_watches', await getRadarWatchTopics()),
    },
  ],
  [
    ...RSS_FEEDS.filter((feed) => feed.source === 'fda_rss').map(rssFeed),
    letterFeed('fda_warning_letters', 'FDA warning letters'),
    letterFeed('opdp_untitled_letters', 'OPDP untitled letters'),
  ],
  RSS_FEEDS.filter((feed) => feed.source === 'ftc_rss').map(rssFeed),
]

export const INGEST_FEEDS: readonly { key: string; label: string }[] = FEED_GROUPS.flat().map(
  ({ key, label }) => ({
    key,
    label,
  }),
)

export type IngestRunSummary = {
  runId: string
  feeds: IngestFeedReport[]
  summarized: number
  clustered: number
}

/** Records a new run, unless one is already running. The caller then executes it with `executeIngestRun`. */
export async function startIngestRun(
  trigger: IngestTrigger,
  requestedById: string | null,
): Promise<Result<{ runId: string }, 'ingest_already_running'>> {
  const now = new Date()
  await db
    .update(regulatoryIngestRuns)
    .set({ state: 'interrupted', finishedAt: now })
    .where(
      and(
        eq(regulatoryIngestRuns.state, 'running'),
        lt(regulatoryIngestRuns.startedAt, new Date(now.getTime() - MAX_RUN_MS)),
      ),
    )
  const running = await db
    .select({ id: regulatoryIngestRuns.id })
    .from(regulatoryIngestRuns)
    .where(eq(regulatoryIngestRuns.state, 'running'))
    .limit(1)
  if (running.length > 0) return err('ingest_already_running')
  const rows = await db
    .insert(regulatoryIngestRuns)
    .values({ trigger, requestedById, startedAt: now })
    .returning({ id: regulatoryIngestRuns.id })
  return ok({ runId: rows[0]!.id })
}

export async function executeIngestRun(runId: string): Promise<IngestRunSummary> {
  const context: FeedContext = { now: new Date() }
  const feeds: IngestFeedReport[] = []
  try {
    await Promise.all(
      FEED_GROUPS.map(async (group) => {
        for (const feed of group) {
          feeds.push(await readFeed(feed, context))
          await saveRunFeeds(runId, feeds)
        }
      }),
    )
    const summary = await summarizePendingUpdates()
    const clustered = await clusterRecentUpdates(context.now)
    // #18: AI drafts Rule changes from the new updates for our operator's queue; a failure never fails the run.
    await draftPendingRuleChanges().catch((error: unknown) =>
      console.error(
        '[regulatory ingest] drafting Rule changes failed:',
        error instanceof Error ? error.message : error,
      ),
    )
    const failedFeeds = feeds.filter((feed) => feed.outcome.status === 'failed').length
    await db
      .update(regulatoryIngestRuns)
      .set({
        state:
          failedFeeds === 0
            ? 'completed'
            : failedFeeds === feeds.length
              ? 'failed'
              : 'completed_with_failures',
        feeds: ordered(feeds),
        summarized: summary.summarized,
        summaryFailures: summary.failed,
        clustered,
        finishedAt: new Date(),
      })
      .where(eq(regulatoryIngestRuns.id, runId))
    return { runId, feeds: ordered(feeds), summarized: summary.summarized, clustered }
  } catch (error) {
    // Infrastructure failure (the database): the run must not stay "running" forever.
    await db
      .update(regulatoryIngestRuns)
      .set({ state: 'failed', feeds: ordered(feeds), finishedAt: new Date() })
      .where(eq(regulatoryIngestRuns.id, runId))
    throw new Error(`Regulatory ingest run ${runId} failed`, { cause: error })
  }
}

/** Reads only the feeds of one source, outside any run (the per-source service contract). */
export async function ingestSourceFeeds(
  source: (typeof REGULATORY_SOURCES)[number],
): Promise<IngestFeedReport[]> {
  const context: FeedContext = { now: new Date() }
  const feeds = FEED_GROUPS.flat().filter((feed) => feed.source === source)
  const reports: IngestFeedReport[] = []
  for (const feed of feeds) reports.push(await readFeed(feed, context))
  return reports
}

export async function getLatestIngestRuns(limit: number) {
  return db.select().from(regulatoryIngestRuns).orderBy(desc(regulatoryIngestRuns.startedAt)).limit(limit)
}

async function readFeed(feed: Feed, context: FeedContext): Promise<IngestFeedReport> {
  let outcome: FeedOutcome
  try {
    outcome = await feed.read(context)
  } catch (error) {
    // A bug or surprise in one feed is that feed's failure; the message never carries secrets.
    console.error(`[regulatory ingest] ${feed.key} threw:`, error instanceof Error ? error.message : error)
    outcome = err('source_unreachable')
  }
  return {
    feed: feed.key,
    source: feed.source,
    outcome: outcome.ok ? { status: 'ok', ...outcome.value } : { status: 'failed', reason: outcome.reason },
  }
}

async function saveRunFeeds(runId: string, feeds: IngestFeedReport[]): Promise<void> {
  await db
    .update(regulatoryIngestRuns)
    .set({ feeds: ordered(feeds) })
    .where(eq(regulatoryIngestRuns.id, runId))
}

function ordered(feeds: IngestFeedReport[]): IngestFeedReport[] {
  const position = new Map(INGEST_FEEDS.map((feed, index) => [feed.key, index]))
  return [...feeds].sort((a, b) => (position.get(a.feed) ?? 0) - (position.get(b.feed) ?? 0))
}

function rssFeed(feed: RssFeed): Feed {
  return {
    key: feed.key,
    source: feed.source,
    label: feed.label,
    read: ({ now }) => ingestRssFeed(feed, now),
  }
}

function letterFeed(source: FdaSource, label: string): Feed {
  return {
    key: source,
    source,
    label,
    read: async ({ now }) => {
      const result = await ingestFdaSource(source, {
        limit: LETTER_LIMIT_PER_RUN,
        since: new Date(now.getTime() - LETTER_LOOKBACK_DAYS * DAY_MS),
      })
      if (!result.ok) return result
      const count = (status: string) =>
        result.value.letters.filter((letter) => letter.outcome.status === status).length
      const added = count('extracted')
      const duplicates = count('duplicate')
      return ok({
        listed: result.value.letters.length,
        added,
        duplicates,
        failed: result.value.letters.length - added - duplicates,
        notModified: false,
      })
    },
  }
}

/** Publication date ≥ yesterday, by the US Eastern calendar the Federal Register publishes on. */
function yesterday(now: Date): Date {
  const eastern = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }))
  eastern.setDate(eastern.getDate() - 1)
  return new Date(
    `${eastern.getFullYear()}-${pad(eastern.getMonth() + 1)}-${pad(eastern.getDate())}T12:00:00Z`,
  )
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

async function getRadarWatchTopics(): Promise<string[]> {
  const rows = await db.selectDistinct({ topic: radarWatches.topic }).from(radarWatches)
  return rows.map((row) => row.topic.trim().toUpperCase())
}
