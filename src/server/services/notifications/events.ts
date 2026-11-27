import { and, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../../db/client'
import { adVersions, auditLog, member, notificationCursors, notifications, user } from '../../db/schema'
import type { Role } from '../../domain/roles'
import type { NotificationKind, Payload } from './payloads'

/**
 * Turns the audit entries other services already write into inbox notifications, exactly once per entry:
 * `ad_sent_to_review` (#5), `review_changes_requested` and `review_approved` (#11), `flag_re_review` (#18).
 * Reading the append-only log keeps those services unaware of notifications.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** A first catch-up for an Organization ignores older entries, so a long history does not flood the inbox. */
const FIRST_CATCH_UP_LOOKBACK_MS = 14 * 24 * 60 * 60_000

const NOTIFYING_ACTIONS = [
  'ad_sent_to_review',
  'review_changes_requested',
  'review_approved',
  'flag_re_review',
] as const
type NotifyingAction = (typeof NOTIFYING_ACTIONS)[number]

/** Who reviews: the people told when an Ad needs a decision. */
const REVIEWING_ROLES: readonly Role[] = ['reviewer', 'admin']

const entryDetails = z.object({
  adId: z.string().optional(),
  adVersionId: z.string().optional(),
  comment: z.string().optional(),
  newFindings: z.array(z.object({ ruleCode: z.string(), text: z.string() })).optional(),
})

type Entry = {
  action: NotifyingAction
  actorId: string | null
  subjectType: string
  subjectId: string
  details: z.infer<typeof entryDetails>
}

type Context = {
  members: { userId: string; role: string }[]
  versions: Map<string, { adId: string; adVersionId: string; authorId: string }>
  names: Map<string, string>
}

type NewNotification = {
  [K in NotificationKind]: { userId: string; kind: K; payload: Payload<K> }
}[NotificationKind]

/** Writes the notifications for every audit entry since the Organization's cursor, then moves the cursor. */
export async function catchUpEventNotifications(organizationId: string): Promise<void> {
  // libSQL transactions take the write lock up front, so two catch-ups never read the same cursor.
  await db.transaction(async (tx) => {
    const cursor = await getCursor(tx, organizationId)
    const [latest] = await tx
      .select({ rowId: sql<number | null>`max(${auditLog}.rowid)` })
      .from(auditLog)
      .where(eq(auditLog.organizationId, organizationId))
    const until = latest?.rowId ?? cursor.auditRowId
    if (until <= cursor.auditRowId) return
    const entries = await getNotifyingEntries(tx, organizationId, cursor, until)
    const context = await getContext(tx, organizationId, entries)
    const rows = entries.flatMap((entry) => notificationsFor(entry, context))
    if (rows.length > 0) {
      await tx.insert(notifications).values(rows.map((row) => ({ organizationId, ...row })))
    }
    await tx
      .update(notificationCursors)
      .set({ auditRowId: until })
      .where(eq(notificationCursors.organizationId, organizationId))
  })
}

type Cursor = { auditRowId: number; isFirst: boolean }

async function getCursor(tx: Tx, organizationId: string): Promise<Cursor> {
  const [row] = await tx
    .select({ auditRowId: notificationCursors.auditRowId })
    .from(notificationCursors)
    .where(eq(notificationCursors.organizationId, organizationId))
  if (row) return { auditRowId: row.auditRowId, isFirst: false }
  await tx.insert(notificationCursors).values({ organizationId, auditRowId: 0 })
  return { auditRowId: 0, isFirst: true }
}

async function getNotifyingEntries(
  tx: Tx,
  organizationId: string,
  cursor: Cursor,
  until: number,
): Promise<Entry[]> {
  const rowId = sql<number>`${auditLog}.rowid`
  const rows = await tx
    .select({
      action: auditLog.action,
      actorId: auditLog.actorId,
      subjectType: auditLog.subjectType,
      subjectId: auditLog.subjectId,
      details: auditLog.details,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.organizationId, organizationId),
        gt(rowId, cursor.auditRowId),
        lte(rowId, until),
        inArray(auditLog.action, [...NOTIFYING_ACTIONS]),
        cursor.isFirst
          ? gte(auditLog.createdAt, new Date(Date.now() - FIRST_CATCH_UP_LOOKBACK_MS))
          : undefined,
      ),
    )
    .orderBy(rowId)
  return rows.flatMap((row) => {
    const details = entryDetails.safeParse(row.details ?? {})
    return details.success && isNotifying(row.action)
      ? [{ ...row, action: row.action, details: details.data }]
      : []
  })
}

function isNotifying(action: string): action is NotifyingAction {
  return (NOTIFYING_ACTIONS as readonly string[]).includes(action)
}

async function getContext(tx: Tx, organizationId: string, entries: Entry[]): Promise<Context> {
  const versionIds = [...new Set(entries.flatMap((entry) => versionIdOf(entry) ?? []))]
  const actorIds = [...new Set(entries.flatMap((entry) => entry.actorId ?? []))]
  const [members, versions, names] = await Promise.all([
    tx
      .select({ userId: member.userId, role: member.role })
      .from(member)
      .where(eq(member.organizationId, organizationId)),
    versionIds.length
      ? tx
          .select({ id: adVersions.id, adId: adVersions.adId, authorId: adVersions.authorId })
          .from(adVersions)
          .where(inArray(adVersions.id, versionIds))
      : [],
    actorIds.length
      ? tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, actorIds))
      : [],
  ])
  return {
    members,
    versions: new Map(versions.map(({ id, adId, authorId }) => [id, { adId, adVersionId: id, authorId }])),
    names: new Map(names.map((row) => [row.id, row.name])),
  }
}

/** Ad-level entries name the Ad Version in their details; Ad Version entries are about their subject. */
function versionIdOf(entry: Entry): string | undefined {
  return entry.subjectType === 'ad_version' ? entry.subjectId : entry.details.adVersionId
}

function notificationsFor(entry: Entry, context: Context): NewNotification[] {
  const versionId = versionIdOf(entry)
  const version = versionId ? context.versions.get(versionId) : undefined
  if (!version) return []
  const by = entry.actorId ? (context.names.get(entry.actorId) ?? 'A former member') : 'Ad Manager'
  const reviewers = context.members
    .filter((row) => (REVIEWING_ROLES as readonly string[]).includes(row.role))
    .map((row) => row.userId)
  const isMember = (userId: string) => context.members.some((row) => row.userId === userId)
  const author = isMember(version.authorId) ? [version.authorId] : []
  const ad = { adId: version.adId, adVersionId: version.adVersionId }
  switch (entry.action) {
    case 'ad_sent_to_review':
      // The author can never review their own Ad Version, so they are not asked to.
      return reviewers
        .filter((userId) => userId !== version.authorId && userId !== entry.actorId)
        .map((userId) => ({ userId, kind: 'review_requested', payload: { ...ad, by } }))
    case 'review_changes_requested':
      return author.map((userId) => ({
        userId,
        kind: 'changes_requested',
        payload: { ...ad, by, comment: entry.details.comment },
      }))
    case 'review_approved':
      return author.map((userId) => ({
        userId,
        kind: 'approved',
        payload: { ...ad, by, praise: entry.details.comment },
      }))
    case 'flag_re_review':
      // Reviewers decide again; the author learns the approval no longer stands.
      return [...new Set([...reviewers, ...author])].map((userId) => ({
        userId,
        kind: 'needs_re_review',
        payload: { ...ad, newFindings: entry.details.newFindings ?? [] },
      }))
  }
}
