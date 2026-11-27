import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../../db/client'
import { adVersions, ads, DIGEST_KINDS, DIGEST_OUTCOMES, digestRuns, notifications } from '../../db/schema'
import type { CommonReason } from '../../domain/reasons'
import { err, ok, type Result } from '../../domain/result'
import type { Actor, Role } from '../../domain/roles'
import { catchUpDigests } from './digests'
import { catchUpEventNotifications } from './events'
import { adLabel } from './labels'
import { payloadSchemas, type AdNotificationKind, type NotificationKind, type Payload } from './payloads'

/**
 * Owned by #21: the in-app inbox (Review requested, Changes requested, Approved, Needs re-review) and the
 * daily digest or weekly summary. Notifications are derived from the audit log and digest periods when the
 * inbox is read, so no other service has to know about them.
 */

export type NotificationsReason = CommonReason

export type { DigestUpdate, EmailDelivery, NotificationKind, WeeklyCounts } from './payloads'

/** The inbox lists this many notifications, newest first. */
const NOTIFICATIONS_SHOWN = 100
const DIGEST_RUNS_SHOWN = 7
const DIGEST_ROLES: readonly Role[] = ['reviewer', 'admin']

/** The Ad a notification is about, with its current label. */
export type AdRef = { adId: string; adVersionId: string; versionNumber: number; label: string }

export type NotificationContent =
  | {
      [K in AdNotificationKind]: { kind: K; ad: AdRef } & Omit<Payload<K>, 'adId' | 'adVersionId'>
    }[AdNotificationKind]
  | ({ kind: 'daily_digest' } & Payload<'daily_digest'>)
  | ({ kind: 'weekly_summary' } & Payload<'weekly_summary'>)
  | { kind: 'unreadable' }

export type NotificationView = { id: string; createdAt: Date; read: boolean; content: NotificationContent }

export type DigestRunView = {
  kind: (typeof DIGEST_KINDS)[number]
  periodKey: string
  outcome: (typeof DIGEST_OUTCOMES)[number]
  updateCount: number
  matchCount: number
  decidedAt: Date
}

/** A part of the catch-up that failed; the inbox still shows what was already there. */
export type CatchUpGap = 'events' | 'digests'

export type InboxView = {
  notifications: NotificationView[]
  /** Unread across the whole inbox, not only the shown page or filter. */
  unreadCount: number
  /** Notifications stored for this person at all, before the filter: tells "none yet" from "none unread". */
  totalCount: number
  digests: { status: 'not_a_recipient' } | { status: 'recipient'; recentRuns: DigestRunView[] }
  catchUp: { status: 'complete' } | { status: 'partial'; gaps: CatchUpGap[] }
}

export const getInboxInput = z.object({ show: z.enum(['all', 'unread']).catch('all') })
export type InboxFilters = z.infer<typeof getInboxInput>

/** The signed-in member's notifications, after turning new audit entries and ended periods into them. */
export async function getInbox(actor: Actor, input: Partial<InboxFilters>): Promise<InboxView> {
  const filters = getInboxInput.parse(input)
  const gaps = await catchUp(actor)
  const mine = and(
    eq(notifications.userId, actor.userId),
    eq(notifications.organizationId, actor.organizationId),
  )
  const [rows, [unread], [total], recentRuns] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(filters.show === 'unread' ? and(mine, isNull(notifications.readAt)) : mine)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(NOTIFICATIONS_SHOWN),
    db
      .select({ total: count() })
      .from(notifications)
      .where(and(mine, isNull(notifications.readAt))),
    db.select({ total: count() }).from(notifications).where(mine),
    getRecentDigestRuns(actor.organizationId),
  ])
  return {
    notifications: await toViews(actor.organizationId, rows),
    unreadCount: unread?.total ?? 0,
    totalCount: total?.total ?? 0,
    digests: DIGEST_ROLES.includes(actor.role)
      ? { status: 'recipient', recentRuns }
      : { status: 'not_a_recipient' },
    catchUp: gaps.length > 0 ? { status: 'partial', gaps } : { status: 'complete' },
  }
}

export const markNotificationReadInput = z.object({ notificationId: z.string() })
/** Marking an already read notification keeps its first read time. */
export async function markNotificationRead(
  actor: Actor,
  input: z.infer<typeof markNotificationReadInput>,
): Promise<Result<{ notificationId: string }, NotificationsReason>> {
  const parsed = markNotificationReadInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const [row] = await db
    .select({ id: notifications.id, readAt: notifications.readAt })
    .from(notifications)
    .where(
      and(
        eq(notifications.id, parsed.data.notificationId),
        eq(notifications.userId, actor.userId),
        eq(notifications.organizationId, actor.organizationId),
      ),
    )
  if (!row) return err('not_found')
  if (row.readAt === null) {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, row.id), isNull(notifications.readAt)))
  }
  return ok({ notificationId: row.id })
}

export const markAllNotificationsReadInput = z.object({ notificationIds: z.array(z.string()) })
/**
 * Marks the notifications the member was looking at as read. Taking the shown ids, not "everything", keeps
 * a notification that arrived after the page rendered unread.
 */
export async function markAllNotificationsRead(
  actor: Actor,
  input: z.infer<typeof markAllNotificationsReadInput>,
): Promise<Result<{ marked: number }, NotificationsReason>> {
  const parsed = markAllNotificationsReadInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  if (parsed.data.notificationIds.length === 0) return ok({ marked: 0 })
  const marked = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        inArray(notifications.id, parsed.data.notificationIds),
        eq(notifications.userId, actor.userId),
        eq(notifications.organizationId, actor.organizationId),
        isNull(notifications.readAt),
      ),
    )
    .returning({ id: notifications.id })
  return ok({ marked: marked.length })
}

// ---------------------------------------------------------------------------------------------------------

/** Each part is independent: a failing Radar read must not hide a review decision, and the reverse. */
async function catchUp(actor: Actor): Promise<CatchUpGap[]> {
  const parts: [CatchUpGap, () => Promise<void>][] = [
    ['events', () => catchUpEventNotifications(actor.organizationId)],
    ['digests', () => catchUpDigests(actor, new Date())],
  ]
  const gaps: CatchUpGap[] = []
  for (const [gap, run] of parts) {
    try {
      await run()
    } catch (error) {
      console.error(`[notifications] ${gap} catch-up failed:`, error instanceof Error ? error.message : error)
      gaps.push(gap)
    }
  }
  return gaps
}

type NotificationRow = typeof notifications.$inferSelect

/** Parses each payload and names its Ad as it reads now. A payload that no longer fits reads `unreadable`. */
async function toViews(organizationId: string, rows: NotificationRow[]): Promise<NotificationView[]> {
  const parsed = rows.map((row) => ({ row, content: parsePayload(row.kind, row.payload) }))
  const versionIds = parsed.flatMap(({ content }) =>
    content && 'adVersionId' in content ? [content.adVersionId] : [],
  )
  const refs = await getAdRefs(organizationId, versionIds)
  return parsed.map(({ row, content }) => ({
    id: row.id,
    createdAt: row.createdAt,
    read: row.readAt !== null,
    content: toContent(content, refs),
  }))
}

type Parsed = { [K in NotificationKind]: { kind: K } & Payload<K> }[NotificationKind]

function parsePayload(kind: NotificationKind, payload: unknown): Parsed | undefined {
  const parsed = payloadSchemas[kind].safeParse(payload)
  return parsed.success ? ({ kind, ...parsed.data } as Parsed) : undefined
}

function toContent(parsed: Parsed | undefined, refs: Map<string, AdRef>): NotificationContent {
  if (!parsed) return { kind: 'unreadable' }
  switch (parsed.kind) {
    case 'daily_digest':
    case 'weekly_summary':
      return parsed
    case 'review_requested':
    case 'changes_requested':
    case 'approved':
    case 'needs_re_review': {
      const { adId: _adId, adVersionId, ...rest } = parsed
      const ad = refs.get(adVersionId)
      return ad ? ({ ...rest, ad } as NotificationContent) : { kind: 'unreadable' }
    }
  }
}

async function getAdRefs(organizationId: string, versionIds: string[]): Promise<Map<string, AdRef>> {
  if (versionIds.length === 0) return new Map()
  const rows = await db
    .select({
      adId: ads.id,
      adVersionId: adVersions.id,
      versionNumber: adVersions.versionNumber,
      fields: adVersions.fields,
    })
    .from(adVersions)
    .innerJoin(ads, eq(ads.id, adVersions.adId))
    .where(and(inArray(adVersions.id, [...new Set(versionIds)]), eq(ads.organizationId, organizationId)))
  return new Map(rows.map(({ fields, ...ref }) => [ref.adVersionId, { ...ref, label: adLabel(fields) }]))
}

async function getRecentDigestRuns(organizationId: string): Promise<DigestRunView[]> {
  const rows = await db
    .select()
    .from(digestRuns)
    .where(eq(digestRuns.organizationId, organizationId))
    .orderBy(desc(digestRuns.createdAt), desc(digestRuns.periodKey))
    .limit(DIGEST_RUNS_SHOWN)
  return rows.map((row) => ({
    kind: row.kind,
    periodKey: row.periodKey,
    outcome: row.outcome,
    updateCount: row.updateCount,
    matchCount: row.matchCount,
    decidedAt: row.createdAt,
  }))
}
