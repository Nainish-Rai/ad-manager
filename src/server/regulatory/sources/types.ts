import type { Result } from '../../domain/result'

/** What one feed read did, or why it could not be read. One feed failing never stops the others. */
export type FeedCounts = {
  listed: number
  added: number
  duplicates: number
  failed: number
  notModified: boolean
}

export type FeedReason = 'source_unreachable' | 'source_format_changed'

export type FeedOutcome = Result<FeedCounts, FeedReason>
