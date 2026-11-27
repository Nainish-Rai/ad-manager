import { and, count, eq, gte, inArray, isNull, lt, type Column } from 'drizzle-orm'

import { db } from '../../db/client'
import {
  ads,
  auditLog,
  digestRuns,
  member,
  notifications,
  organization,
  regulatoryUpdates,
  user,
} from '../../db/schema'
import type { Actor, Role } from '../../domain/roles'
import { getRadar, type RadarUpdateView } from '../radar'
import { logEmail, renderDailyDigestEmail, renderWeeklySummaryEmail, type DigestEmail } from './email'
import type { DigestUpdate, EmailDelivery, WeeklyCounts } from './payloads'

/**
 * Digests for the people who review (#1 story 65): a daily digest only for a UTC day whose stored Regulatory
 * Updates match the Organization's Ads, otherwise a weekly summary for an ISO week with no daily digest.
 * Each period is decided once, after it ends, and recorded in `digest_runs` whatever the outcome.
 */

const DAY_MS = 24 * 60 * 60_000
/** Days looked back on each catch-up: covers every day of the last completed ISO week. */
const DAYS_EVALUATED = 14
const DIGEST_ROLES: readonly Role[] = ['reviewer', 'admin']

type Period = { key: string; from: Date; to: Date }
type Recipient = { userId: string; email: string }

export async function catchUpDigests(actor: Actor, now: Date): Promise<void> {
  const organizationId = actor.organizationId
  const [org] = await db
    .select({ createdAt: organization.createdAt })
    .from(organization)
    .where(eq(organization.id, organizationId))
  if (!org) return
  const days = completedDays(now).filter((day) => day.to > org.createdAt)
  const week = lastCompletedWeek(now)
  const decided = await getDecidedPeriods(organizationId, [...days.map((day) => day.key), week.key])
  const recipients = await getRecipients(organizationId)
  const radar = lazyRadarMatches(actor)
  const sentDays = new Set(decided.filter((run) => run.outcome === 'sent').map((run) => run.periodKey))
  for (const day of days) {
    if (decided.some((run) => run.kind === 'daily_digest' && run.periodKey === day.key)) continue
    if (await decideDay(organizationId, day, recipients, radar)) sentDays.add(day.key)
  }
  if (week.to <= org.createdAt) return
  if (decided.some((run) => run.kind === 'weekly_summary' && run.periodKey === week.key)) return
  const coveredByDaily = days.some(
    (day) => day.from >= week.from && day.to <= week.to && sentDays.has(day.key),
  )
  await decideWeek(organizationId, week, recipients, coveredByDaily)
}

// ---------------------------------------------------------------------------------------------------------
// Daily digest

/** Returns true when a daily digest went out for the day. */
async function decideDay(
  organizationId: string,
  day: Period,
  recipients: Recipient[],
  radar: () => Promise<Map<string, RadarUpdateView>>,
): Promise<boolean> {
  const stored = await db
    .select({ id: regulatoryUpdates.id })
    .from(regulatoryUpdates)
    .where(
      and(
        isNull(regulatoryUpdates.clusterOfId),
        gte(regulatoryUpdates.createdAt, day.from),
        lt(regulatoryUpdates.createdAt, day.to),
      ),
    )
  const matches = stored.length ? await radar() : new Map<string, RadarUpdateView>()
  const updates = stored.flatMap(({ id }) => {
    const update = matches.get(id)
    return update ? [toDigestUpdate(update)] : []
  })
  const counts = { updateCount: stored.length, matchCount: updates.length }
  if (updates.length === 0) {
    await recordRun(organizationId, { kind: 'daily_digest', key: day.key, outcome: 'no_matches', ...counts })
    return false
  }
  const email = renderDailyDigestEmail(day.key, updates)
  return deliver(organizationId, recipients, email, {
    run: { kind: 'daily_digest', key: day.key, outcome: 'sent', ...counts },
    notification: (delivery) => ({
      kind: 'daily_digest',
      payload: { day: day.key, updates, email: delivery },
    }),
  })
}

/** The Radar's matching of Regulatory Updates to the Organization's current Ads, read at most once. */
function lazyRadarMatches(actor: Actor): () => Promise<Map<string, RadarUpdateView>> {
  let matches: Promise<Map<string, RadarUpdateView>> | undefined
  return () => {
    matches ??= getRadar(actor, { affects: 'mine' }).then(
      (view) => new Map(view.updates.map((update) => [update.id, update])),
    )
    return matches
  }
}

function toDigestUpdate(update: RadarUpdateView): DigestUpdate {
  const affected = update.affectedAds.status === 'some' ? update.affectedAds.ads : []
  return {
    id: update.id,
    source: update.source,
    title: update.title,
    url: update.url,
    ads: affected.map(({ adId, label, matched }) => ({ adId, label, matched })),
  }
}

// ---------------------------------------------------------------------------------------------------------
// Weekly summary

async function decideWeek(
  organizationId: string,
  week: Period,
  recipients: Recipient[],
  coveredByDaily: boolean,
): Promise<void> {
  if (coveredByDaily) {
    await recordRun(organizationId, { kind: 'weekly_summary', key: week.key, outcome: 'covered_by_daily' })
    return
  }
  const counts = await getWeeklyCounts(organizationId, week)
  const from = dayKey(week.from)
  const to = dayKey(new Date(week.to.getTime() - DAY_MS))
  await deliver(organizationId, recipients, renderWeeklySummaryEmail(from, to, counts), {
    run: { kind: 'weekly_summary', key: week.key, outcome: 'sent', updateCount: counts.regulatoryUpdates },
    notification: (delivery) => ({
      kind: 'weekly_summary',
      payload: { week: week.key, from, to, counts, email: delivery },
    }),
  })
}

async function getWeeklyCounts(organizationId: string, week: Period): Promise<WeeklyCounts> {
  const inWeek = (column: Column) => and(gte(column, week.from), lt(column, week.to))
  const [actions, [stored], states] = await Promise.all([
    db
      .select({ action: auditLog.action, total: count() })
      .from(auditLog)
      .where(and(eq(auditLog.organizationId, organizationId), inWeek(auditLog.createdAt)))
      .groupBy(auditLog.action),
    db
      .select({ total: count() })
      .from(regulatoryUpdates)
      .where(and(isNull(regulatoryUpdates.clusterOfId), inWeek(regulatoryUpdates.createdAt))),
    db
      .select({ state: ads.state, total: count() })
      .from(ads)
      .where(
        and(eq(ads.organizationId, organizationId), inArray(ads.state, ['in_review', 'needs_re_review'])),
      )
      .groupBy(ads.state),
  ])
  const ofAction = (action: string) => actions.find((row) => row.action === action)?.total ?? 0
  const ofState = (state: string) => states.find((row) => row.state === state)?.total ?? 0
  return {
    regulatoryUpdates: stored?.total ?? 0,
    sentToReview: ofAction('ad_sent_to_review'),
    approved: ofAction('review_approved'),
    changesRequested: ofAction('review_changes_requested'),
    flaggedForReReview: ofAction('flag_re_review'),
    waitingForReview: ofState('in_review'),
    needsReReview: ofState('needs_re_review'),
  }
}

// ---------------------------------------------------------------------------------------------------------
// Recording and delivery

type Run = {
  kind: (typeof digestRuns.$inferInsert)['kind']
  key: string
  outcome: (typeof digestRuns.$inferInsert)['outcome']
  updateCount?: number
  matchCount?: number
}

type DigestNotification =
  | { kind: 'daily_digest'; payload: Record<string, unknown> }
  | { kind: 'weekly_summary'; payload: Record<string, unknown> }

/**
 * Records the period and writes one inbox notification per recipient in the same transaction, then logs the
 * email. Another request that decided the period first wins: nothing is written twice.
 */
async function deliver(
  organizationId: string,
  recipients: Recipient[],
  email: DigestEmail,
  { run, notification }: { run: Run; notification: (delivery: EmailDelivery) => DigestNotification },
): Promise<boolean> {
  const to = recipients.map((recipient) => recipient.email)
  const { kind, payload } = notification({ status: 'logged_to_console', to })
  const delivered = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(digestRuns)
      .values(runValues(organizationId, run, recipients.length))
      .onConflictDoNothing()
      .returning({ id: digestRuns.id })
    if (!inserted) return false
    if (recipients.length > 0) {
      await tx
        .insert(notifications)
        .values(recipients.map(({ userId }) => ({ organizationId, userId, kind, payload })))
    }
    return true
  })
  if (delivered && to.length > 0) logEmail(to, email)
  return delivered
}

async function recordRun(organizationId: string, run: Run): Promise<void> {
  await db
    .insert(digestRuns)
    .values(runValues(organizationId, run, 0))
    .onConflictDoNothing()
}

function runValues(organizationId: string, run: Run, recipientCount: number) {
  return {
    organizationId,
    kind: run.kind,
    periodKey: run.key,
    outcome: run.outcome,
    updateCount: run.updateCount ?? 0,
    matchCount: run.matchCount ?? 0,
    recipientCount,
  }
}

async function getDecidedPeriods(organizationId: string, keys: string[]) {
  return db
    .select({ kind: digestRuns.kind, periodKey: digestRuns.periodKey, outcome: digestRuns.outcome })
    .from(digestRuns)
    .where(and(eq(digestRuns.organizationId, organizationId), inArray(digestRuns.periodKey, keys)))
}

async function getRecipients(organizationId: string): Promise<Recipient[]> {
  return db
    .select({ userId: member.userId, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), inArray(member.role, [...DIGEST_ROLES])))
}

// ---------------------------------------------------------------------------------------------------------
// Periods (UTC)

/** The last DAYS_EVALUATED whole UTC days before `now`, oldest first. */
function completedDays(now: Date): Period[] {
  const today = startOfUtcDay(now)
  return Array.from({ length: DAYS_EVALUATED }, (_, index) => {
    const from = new Date(today.getTime() - (DAYS_EVALUATED - index) * DAY_MS)
    return { key: dayKey(from), from, to: new Date(from.getTime() + DAY_MS) }
  })
}

/** The ISO week (Monday to Sunday, UTC) before the one containing `now`. */
function lastCompletedWeek(now: Date): Period {
  const today = startOfUtcDay(now)
  const sinceMonday = (today.getUTCDay() + 6) % 7
  const to = new Date(today.getTime() - sinceMonday * DAY_MS)
  const from = new Date(to.getTime() - 7 * DAY_MS)
  return { key: isoWeekKey(from), from, to }
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** `2026-W48`: the ISO year is the year of the week's Thursday. */
function isoWeekKey(monday: Date): string {
  const thursday = new Date(monday.getTime() + 3 * DAY_MS)
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1)
  const week = Math.floor((thursday.getTime() - yearStart) / DAY_MS / 7) + 1
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}
