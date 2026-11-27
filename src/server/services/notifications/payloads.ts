import { z } from 'zod'

import { REGULATORY_SOURCES } from '../../db/schema'

/**
 * The JSON stored on each notification, one schema per kind. Rows are parsed on the way out: a payload that
 * no longer fits reads as `unreadable` instead of crashing the inbox.
 */

/** Notifications about an Ad store only its ids (the shape #2's seed uses); labels are read fresh. */
const adIds = { adId: z.string(), adVersionId: z.string() }

/** Digests are emailed; locally the email is written to the server console, never sent. */
const emailDelivery = z.object({ status: z.literal('logged_to_console'), to: z.array(z.string()) })
export type EmailDelivery = z.infer<typeof emailDelivery>

const digestUpdate = z.object({
  id: z.string(),
  source: z.enum(REGULATORY_SOURCES),
  title: z.string(),
  url: z.string(),
  ads: z.array(z.object({ adId: z.string(), label: z.string(), matched: z.string() })),
})
export type DigestUpdate = z.infer<typeof digestUpdate>

const weeklyCounts = z.object({
  regulatoryUpdates: z.number(),
  sentToReview: z.number(),
  approved: z.number(),
  changesRequested: z.number(),
  flaggedForReReview: z.number(),
  waitingForReview: z.number(),
  needsReReview: z.number(),
})
export type WeeklyCounts = z.infer<typeof weeklyCounts>

export const payloadSchemas = {
  review_requested: z.object({ ...adIds, by: z.string().optional() }),
  changes_requested: z.object({ ...adIds, by: z.string().optional(), comment: z.string().optional() }),
  approved: z.object({ ...adIds, by: z.string().optional(), praise: z.string().optional() }),
  needs_re_review: z.object({
    ...adIds,
    newFindings: z.array(z.object({ ruleCode: z.string(), text: z.string() })).default([]),
  }),
  daily_digest: z.object({ day: z.string(), updates: z.array(digestUpdate), email: emailDelivery }),
  weekly_summary: z.object({
    week: z.string(),
    from: z.string(),
    to: z.string(),
    counts: weeklyCounts,
    email: emailDelivery,
  }),
} as const

export type NotificationKind = keyof typeof payloadSchemas
export type AdNotificationKind = Exclude<NotificationKind, 'daily_digest' | 'weekly_summary'>
export type Payload<K extends NotificationKind> = z.infer<(typeof payloadSchemas)[K]>
