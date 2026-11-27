/**
 * Regulatory ingest (#2 module table): run every source, summarize and cluster what is new, and say which
 * of an Organization's Ads an update may affect. Feeds, parsers, dedupe keys and AI prompts stay inside.
 */
export {
  executeIngestRun,
  getLatestIngestRuns,
  INGEST_FEEDS,
  ingestSourceFeeds,
  MAX_RUN_MS,
  startIngestRun,
  type IngestRunSummary,
  type IngestTrigger,
} from './ingest'
export { startDailyIngestScheduler } from './scheduler'
export type { FeedReason } from './sources/types'
export { matchAffectedAds, type AdText, type AffectedAd, type UpdateWording } from './wording'
