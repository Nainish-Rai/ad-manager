import { and, eq, inArray, or, sql } from 'drizzle-orm'

import { db } from '../db/client'
import { adVersions, ads, auditLog, user } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/**
 * Owned by #11: the append-only audit log writer and the audit trail per Ad. Rows are only ever inserted
 * (database triggers refuse UPDATE and DELETE, migration 0001).
 */

export type AuditReason = CommonReason

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Who caused an entry: a member, or a workflow acting for the system. */
export type AuditActor =
  { kind: 'member'; userId: string; organizationId: string } | { kind: 'system'; organizationId: string }

/** Ad-level entries use subject `ad`; entries about one Ad Version use `ad_version` and carry `adId`. */
export type AuditEntry = {
  action: string
  subject: { type: 'ad'; id: string } | { type: 'ad_version'; id: string; adId: string }
  details: Record<string, unknown>
}

export function auditActorOf(actor: Actor): AuditActor {
  return { kind: 'member', userId: actor.userId, organizationId: actor.organizationId }
}

/** Appends one entry. Pass the transaction that made the change so the entry and the change commit together. */
export async function recordAuditEntry(
  executor: Tx | typeof db,
  by: AuditActor,
  entry: AuditEntry,
): Promise<void> {
  const adId = entry.subject.type === 'ad_version' ? { adId: entry.subject.adId } : {}
  await executor.insert(auditLog).values({
    organizationId: by.organizationId,
    actorKind: by.kind,
    actorId: by.kind === 'member' ? by.userId : null,
    action: entry.action,
    subjectType: entry.subject.type,
    subjectId: entry.subject.id,
    details: { ...adId, ...entry.details },
  })
}

export type AuditTrailEntry = {
  id: string
  at: Date
  actor: { kind: 'member'; name: string } | { kind: 'system' }
  action: string
  /** The Ad Version the entry concerns, when it names one. */
  adVersion: { status: 'none' } | { status: 'known'; number: number }
  details: Readonly<Record<string, unknown>>
}

export type AuditTrail = { adId: string; entries: readonly AuditTrailEntry[] }

/** Every entry about an Ad and its Ad Versions, oldest first. Any member of the Organization can read it. */
export async function getAdAuditTrail(actor: Actor, adId: string): Promise<Result<AuditTrail, AuditReason>> {
  const [ad] = await db
    .select({ id: ads.id })
    .from(ads)
    .where(and(eq(ads.id, adId), eq(ads.organizationId, actor.organizationId)))
  if (!ad) return err('not_found')
  const versions = await db
    .select({ id: adVersions.id, number: adVersions.versionNumber })
    .from(adVersions)
    .where(eq(adVersions.adId, adId))
  const numberOf = new Map(versions.map((version) => [version.id, version.number]))
  const rows = await db
    .select({ entry: auditLog, actorName: user.name })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(
      and(
        eq(auditLog.organizationId, actor.organizationId),
        or(
          and(eq(auditLog.subjectType, 'ad'), eq(auditLog.subjectId, adId)),
          and(
            eq(auditLog.subjectType, 'ad_version'),
            inArray(
              auditLog.subjectId,
              versions.map((version) => version.id),
            ),
          ),
        ),
      ),
    )
    // Insertion order: created_at defaults to whole seconds, and an append-only log's rowid never goes back.
    .orderBy(sql`${auditLog}.rowid`)
  return ok({
    adId,
    entries: rows.map(({ entry, actorName }) => {
      const details = entry.details ?? {}
      const versionId = entry.subjectType === 'ad_version' ? entry.subjectId : details.adVersionId
      const number = typeof versionId === 'string' ? numberOf.get(versionId) : undefined
      return {
        id: entry.id,
        at: entry.createdAt,
        actor:
          entry.actorKind === 'member'
            ? { kind: 'member', name: actorName ?? 'Former member' }
            : { kind: 'system' },
        action: entry.action,
        adVersion: number === undefined ? { status: 'none' } : { status: 'known', number },
        details,
      }
    }),
  })
}
