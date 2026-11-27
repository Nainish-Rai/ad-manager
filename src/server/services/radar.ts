import { and, desc, eq, inArray, isNull, type SQL } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../ai'
import { db } from '../db/client'
import {
  ads,
  adVersions,
  precedents,
  radarWatches,
  REGULATORY_SOURCES,
  regulatoryUpdates,
  type IngestFeedReport,
} from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, notImplemented, ok, type Result } from '../domain/result'
import type { Actor, Role, SystemActor } from '../domain/roles'
import type { RegulatoryUpdateState } from '../domain/states'
import {
  executeIngestRun,
  getLatestIngestRuns,
  INGEST_FEEDS,
  ingestSourceFeeds,
  matchAffectedAds,
  MAX_RUN_MS,
  startIngestRun,
  type AdText,
  type IngestRunSummary,
} from '../regulatory'

/** The Regulatory Radar: watched products and the daily ingest (#1 stories 8, 59-60, 65). */

export type RadarReason =
  CommonReason | AiReason | 'source_unreachable' | 'source_format_changed' | 'ingest_already_running'

export type RegulatorySource = (typeof REGULATORY_SOURCES)[number]

/** Who may press "Run ingest now". Every member can read the Radar. */
const INGEST_ROLES: readonly Role[] = ['reviewer', 'admin']
/** The Radar lists this many top-level updates, newest first. */
const UPDATES_SHOWN = 100
/** A daily ingest older than this means the Radar may be missing a day. */
export const RADAR_STALE_AFTER_MS = 36 * 60 * 60_000
const AD_LABEL_CHARS = 80

export const chooseRadarWatchesInput = z.object({ topics: z.array(z.string().trim().min(1)) })
export async function chooseRadarWatches(
  actor: Actor,
  input: z.infer<typeof chooseRadarWatchesInput>,
): Promise<Result<{ topics: string[] }, RadarReason>> {
  return notImplemented()
}

export const ingestRegulatorySourceInput = z.object({
  source: z.enum(REGULATORY_SOURCES),
  since: z.date(),
  idempotencyKey: z.string(),
})
/**
 * Reads every feed of one source outside a run. `since` is ignored: each feed keeps its own window
 * (Federal Register since yesterday, RSS two weeks, letters by their listing) and dedupe makes re-runs safe.
 */
export async function ingestRegulatorySource(
  actor: SystemActor,
  input: z.infer<typeof ingestRegulatorySourceInput>,
): Promise<Result<{ fetched: number; duplicates: number; failed: number }, RadarReason>> {
  const parsed = ingestRegulatorySourceInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const reports = await ingestSourceFeeds(parsed.data.source)
  const read = reports.flatMap((report) => (report.outcome.status === 'ok' ? [report.outcome] : []))
  const firstFailure = reports.find((report) => report.outcome.status === 'failed')?.outcome
  if (read.length === 0 && firstFailure?.status === 'failed') return err(firstFailure.reason)
  return ok({
    fetched: read.reduce((total, outcome) => total + outcome.added, 0),
    duplicates: read.reduce((total, outcome) => total + outcome.duplicates, 0),
    failed: read.reduce((total, outcome) => total + outcome.failed, 0) + reports.length - read.length,
  })
}

export const runRegulatoryIngestInput = z.object({ trigger: z.enum(['schedule', 'script']) })
/** The whole daily ingest, awaited: for the script and cron. */
export async function runRegulatoryIngest(
  actor: SystemActor,
  input: z.infer<typeof runRegulatoryIngestInput>,
): Promise<Result<IngestRunSummary, RadarReason>> {
  const parsed = runRegulatoryIngestInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const started = await startIngestRun(parsed.data.trigger, null)
  if (!started.ok) return started
  return ok(await executeIngestRun(started.value.runId))
}

/**
 * "Run ingest now": records the run and starts it. The caller keeps `completion` alive past the response
 * (Next's `after`); the Radar shows the run as running until it finishes.
 */
export async function startRegulatoryIngest(
  actor: Actor,
): Promise<Result<{ runId: string; completion: Promise<IngestRunSummary> }, RadarReason>> {
  if (!INGEST_ROLES.includes(actor.role)) return err('forbidden_role')
  const started = await startIngestRun('manual', actor.userId)
  if (!started.ok) return started
  return ok({ runId: started.value.runId, completion: executeIngestRun(started.value.runId) })
}

export const getRadarInput = z.object({
  source: z.enum(['all', ...REGULATORY_SOURCES]).catch('all'),
  affects: z.enum(['all', 'mine']).catch('all'),
  watched: z.enum(['all', 'watched']).catch('all'),
})
export type RadarFilters = z.infer<typeof getRadarInput>

export type AffectedAdView = { adId: string; label: string; versionNumber: number; matched: string }

export type RadarClusterMember = {
  id: string
  source: RegulatorySource
  title: string
  url: string
  publishedAt: Date
}

export type RadarUpdateView = {
  id: string
  source: RegulatorySource
  title: string
  url: string
  publishedAt: Date
  state: RegulatoryUpdateState
  failure: 'parse_failed' | 'no_extractable_text' | 'extraction_failed' | null
  summary: { status: 'ready'; text: string } | { status: 'pending' }
  affectedAds: { status: 'none' } | { status: 'some'; ads: AffectedAdView[] }
  cluster: RadarClusterMember[]
  watched: boolean
}

export type IngestFeedView = IngestFeedReport & { label: string }

export type IngestRunView = {
  id: string
  trigger: 'manual' | 'schedule' | 'script'
  state: 'running' | 'completed' | 'completed_with_failures' | 'failed' | 'interrupted'
  startedAt: Date
  finishedAt: Date | null
  feeds: IngestFeedView[]
  /** Feeds not reported yet: still waiting while the run is running. */
  pendingFeeds: string[]
  added: number
  summarized: number
  summaryFailures: number
  clustered: number
}

export type RadarView = {
  updates: RadarUpdateView[]
  /** Top-level updates stored at all, before filters: tells "no updates yet" from "none match". */
  storedUpdates: number
  latestRun: { status: 'never' } | { status: 'run'; run: IngestRunView }
  /** The newest finished run, for staleness while another one runs. */
  lastFinishedAt: Date | null
  watches: string[]
  canRunIngest: boolean
}

export async function getRadar(actor: Actor, input: Partial<RadarFilters>): Promise<RadarView> {
  const filters = getRadarInput.parse(input)
  const [runs, watches, organizationAds, storedUpdates] = await Promise.all([
    getLatestIngestRuns(5),
    getWatchTopics(actor.organizationId),
    getCurrentAdTexts(actor.organizationId),
    countTopLevelUpdates(),
  ])
  const updates = await getTopLevelUpdates(filters.source === 'all' ? undefined : filters.source)
  const views = await toUpdateViews(updates, organizationAds, watches)
  const lastFinished = runs.find((run) => run.finishedAt !== null && run.state !== 'failed')
  return {
    updates: views
      .filter((view) => filters.affects === 'all' || view.affectedAds.status === 'some')
      .filter((view) => filters.watched === 'all' || view.watched),
    storedUpdates,
    latestRun: runs[0] ? { status: 'run', run: toRunView(runs[0]) } : { status: 'never' },
    lastFinishedAt: lastFinished?.finishedAt ?? null,
    watches,
    canRunIngest: INGEST_ROLES.includes(actor.role),
  }
}

const updateColumns = {
  id: regulatoryUpdates.id,
  source: regulatoryUpdates.source,
  title: regulatoryUpdates.title,
  url: regulatoryUpdates.url,
  publishedAt: regulatoryUpdates.publishedAt,
  state: regulatoryUpdates.state,
  failure: regulatoryUpdates.failure,
  summary: regulatoryUpdates.summary,
  rawText: regulatoryUpdates.rawText,
  keyPhrases: regulatoryUpdates.keyPhrases,
  clusterOfId: regulatoryUpdates.clusterOfId,
}

type UpdateRow = Awaited<ReturnType<typeof getTopLevelUpdates>>[number]

async function getTopLevelUpdates(source: RegulatorySource | undefined) {
  const conditions: SQL[] = [isNull(regulatoryUpdates.clusterOfId)]
  if (source) conditions.push(eq(regulatoryUpdates.source, source))
  return db
    .select(updateColumns)
    .from(regulatoryUpdates)
    .where(and(...conditions))
    .orderBy(desc(regulatoryUpdates.publishedAt), desc(regulatoryUpdates.createdAt))
    .limit(UPDATES_SHOWN)
}

async function countTopLevelUpdates(): Promise<number> {
  return db.$count(regulatoryUpdates, isNull(regulatoryUpdates.clusterOfId))
}

async function toUpdateViews(
  updates: UpdateRow[],
  organizationAds: (AdText & { label: string; versionNumber: number })[],
  watches: string[],
): Promise<RadarUpdateView[]> {
  const ids = updates.map((update) => update.id)
  const members = ids.length
    ? await db
        .select(updateColumns)
        .from(regulatoryUpdates)
        .where(inArray(regulatoryUpdates.clusterOfId, ids))
    : []
  const allIds = [...ids, ...members.map((member) => member.id)]
  const quotes = allIds.length
    ? await db
        .select({ regulatoryUpdateId: precedents.regulatoryUpdateId, quotedText: precedents.quotedText })
        .from(precedents)
        .where(inArray(precedents.regulatoryUpdateId, allIds))
    : []
  const adsById = new Map(organizationAds.map((ad) => [ad.adId, ad]))
  return updates.map((update) => {
    const cluster = members.filter((member) => member.clusterOfId === update.id)
    const told = [update, ...cluster]
    const affected = matchAffectedAds(
      {
        title: told.map((row) => row.title).join(' \n '),
        text: told.map((row) => `${row.summary ?? ''} ${row.rawText ?? ''}`).join(' \n '),
        keyPhrases: told.flatMap((row) => row.keyPhrases ?? []),
        quotes: quotes
          .filter((quote) => told.some((row) => row.id === quote.regulatoryUpdateId))
          .map((quote) => quote.quotedText),
      },
      organizationAds,
    )
    const affectedAds = affected.flatMap((match) => {
      const ad = adsById.get(match.adId)
      return ad
        ? [{ adId: ad.adId, label: ad.label, versionNumber: ad.versionNumber, matched: match.matched }]
        : []
    })
    return {
      id: update.id,
      source: update.source,
      title: update.title,
      url: update.url,
      publishedAt: update.publishedAt,
      state: update.state,
      failure: update.failure,
      summary: update.summary ? { status: 'ready', text: update.summary } : { status: 'pending' },
      affectedAds: affectedAds.length > 0 ? { status: 'some', ads: affectedAds } : { status: 'none' },
      cluster: cluster.map(({ id, source, title, url, publishedAt }) => ({
        id,
        source,
        title,
        url,
        publishedAt,
      })),
      watched: told.some((row) =>
        mentionsWatch(`${row.title} ${row.summary ?? ''} ${row.rawText ?? ''}`, watches),
      ),
    }
  })
}

/** The current Ad Version of every Ad in the Organization, as one text to match. */
async function getCurrentAdTexts(organizationId: string) {
  const rows = await db
    .select({ adId: ads.id, versionNumber: adVersions.versionNumber, fields: adVersions.fields })
    .from(ads)
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .where(eq(ads.organizationId, organizationId))
  return rows.map((row) => {
    const values = Object.values(row.fields).filter((value) => typeof value === 'string' && value.trim())
    const label = (row.fields.headline ?? values[0] ?? 'Untitled Ad').trim()
    return {
      adId: row.adId,
      versionNumber: row.versionNumber,
      label: label.length > AD_LABEL_CHARS ? `${label.slice(0, AD_LABEL_CHARS - 1)}…` : label,
      text: values.join(' \n '),
    }
  })
}

async function getWatchTopics(organizationId: string): Promise<string[]> {
  const rows = await db
    .select({ topic: radarWatches.topic })
    .from(radarWatches)
    .where(eq(radarWatches.organizationId, organizationId))
  return [...new Set(rows.map((row) => row.topic.trim()).filter(Boolean))]
}

function mentionsWatch(text: string, watches: string[]): boolean {
  const haystack = text.toLowerCase()
  return watches.some((topic) => haystack.includes(topic.toLowerCase()))
}

function toRunView(run: Awaited<ReturnType<typeof getLatestIngestRuns>>[number]): IngestRunView {
  const labels = new Map(INGEST_FEEDS.map((feed) => [feed.key, feed.label]))
  // A run whose server died never finishes; after MAX_RUN_MS it reads as interrupted.
  const interrupted = run.state === 'running' && Date.now() - run.startedAt.getTime() > MAX_RUN_MS
  const reported = new Set(run.feeds.map((feed) => feed.feed))
  return {
    id: run.id,
    trigger: run.trigger,
    state: interrupted ? 'interrupted' : run.state,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    feeds: run.feeds.map((feed) => ({ ...feed, label: labels.get(feed.feed) ?? feed.feed })),
    pendingFeeds: INGEST_FEEDS.filter((feed) => !reported.has(feed.key)).map((feed) => feed.label),
    added: run.feeds.reduce(
      (total, feed) => total + (feed.outcome.status === 'ok' ? feed.outcome.added : 0),
      0,
    ),
    summarized: run.summarized,
    summaryFailures: run.summaryFailures,
    clustered: run.clustered,
  }
}
