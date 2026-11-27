import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../db/client'
import {
  adPerformance,
  ads,
  adVersions,
  auditLog,
  brands,
  briefs,
  performanceImports,
  user,
  variantRuns,
  variants,
  type UnmatchedRow,
} from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import { adTitle, type AdFields, type Channel } from './ads-fields'
import {
  MAX_PERFORMANCE_CSV_BYTES,
  parsePerformanceCsv,
  type Period,
  type PerformanceRow,
  type RowKeys,
  type RowMetrics,
} from './performance-csv'
import { rankByHeuristics, type HeuristicRank } from './performance-ranking'

/** Owned by #22: performance CSV import and Variant ranking. */

export type PerformanceReason =
  CommonReason | 'csv_unrecognized_format' | 'csv_no_matching_ads' | 'csv_too_large' | 'csv_no_rows'

export { MAX_PERFORMANCE_CSV_BYTES, MAX_PERFORMANCE_CSV_ROWS } from './performance-csv'
export type { RankingSignal } from './performance-ranking'
export type { Period } from './performance-csv'
export type { UnmatchedRow } from '../db/schema'

/** After this long without a new import, the Performance screen says its numbers may be out of date. */
export const PERFORMANCE_STALE_AFTER_MS = 7 * 24 * 60 * 60_000
/** How many of the newest Variant runs are ranked. */
export const RANKED_RUNS_SHOWN = 3

export const importPerformanceCsvInput = z.object({ file: z.instanceof(File) })
/**
 * Reads a Meta or Google performance report, matches each row to an Ad by our Ad ID or exported Ad name and
 * stores the metrics per Ad. Rows that match no Ad, or fail to parse, are kept on the import and listed.
 */
export async function importPerformanceCsv(
  actor: Actor,
  input: z.infer<typeof importPerformanceCsvInput>,
): Promise<
  Result<{ importId: string; matchedAdCount: number; unmatchedRowCount: number }, PerformanceReason>
> {
  if (!canImport(actor)) return err('forbidden_role')
  if (input.file.size > MAX_PERFORMANCE_CSV_BYTES) return err('csv_too_large')
  const parsed = parsePerformanceCsv(new Uint8Array(await input.file.arrayBuffer()))
  switch (parsed.status) {
    case 'unrecognized':
      return err('csv_unrecognized_format')
    case 'too_many_rows':
      return err('csv_too_large')
    case 'parsed':
      break
  }
  const countable = parsed.rows.filter((row) => row.status !== 'total')
  if (countable.length === 0) return err('csv_no_rows')
  const matched = matchRows(countable, await getAdIndex(actor), parsed.platform)
  if (matched.perAd.size === 0) return err('csv_no_matching_ads')
  const importId = await storeImport(actor, {
    fileName: input.file.name,
    platform: parsed.platform,
    rows: parsed.rows,
    matched,
  })
  return ok({ importId, matchedAdCount: matched.perAd.size, unmatchedRowCount: matched.unmatched.length })
}

// ---------------------------------------------------------------------------------------------------------
// Matching

type IndexedAd = { id: string; channel: Channel }

/** Every Ad of the Organization by id, and by each name an export gave it, normalized. */
type AdIndex = { byId: Map<string, IndexedAd>; byName: Map<string, IndexedAd[]> }

async function getAdIndex(actor: Actor): Promise<AdIndex> {
  const rows = await db
    .select({
      id: ads.id,
      channel: ads.channel,
      brandName: brands.name,
      versionNumber: adVersions.versionNumber,
      fields: adVersions.fields,
    })
    .from(ads)
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(adVersions, eq(adVersions.adId, ads.id))
    .where(eq(ads.organizationId, actor.organizationId))
  const byId = new Map<string, IndexedAd>()
  const byName = new Map<string, IndexedAd[]>()
  for (const row of rows) {
    const ad = { id: row.id, channel: row.channel }
    byId.set(row.id, ad)
    for (const name of exportedNames(row.brandName, row.versionNumber, row.fields)) {
      const key = nameKey(name)
      const named = byName.get(key) ?? []
      if (!named.some((entry) => entry.id === ad.id)) byName.set(key, [...named, ad])
    }
  }
  return { byId, byName }
}

/** The names the export CSV gives an Ad Version (Ad name, Meta ad set or Google ad group), and its plain title. */
function exportedNames(brandName: string, versionNumber: number, fields: AdFields): string[] {
  const title = adTitle(fields)
  return [title, `${title} (Ad Version ${versionNumber})`, `${brandName} – ${title}`]
}

/** Case, spacing and dash style differ between what we exported and what the platform reports back. */
function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ')
}

type MatchedRows = {
  perAd: Map<string, RowMetrics>
  matchedRowCount: number
  unmatched: UnmatchedRow[]
  period: Period
}

function matchRows(rows: readonly PerformanceRow[], index: AdIndex, platform: Channel): MatchedRows {
  const perAd = new Map<string, RowMetrics>()
  const unmatched: UnmatchedRow[] = []
  let matchedRowCount = 0
  let period: Period = { status: 'not_stated' }
  for (const row of rows) {
    switch (row.status) {
      case 'total':
        break
      case 'invalid':
        unmatched.push({ line: row.line, label: row.label, outcome: 'invalid_row', problems: row.problems })
        break
      case 'valid': {
        const match = matchAd(row.keys, index, platform)
        if (match.status !== 'matched') {
          unmatched.push({ line: row.line, label: row.label, outcome: match.status, problems: [] })
          break
        }
        matchedRowCount++
        perAd.set(match.adId, addMetrics(perAd.get(match.adId), row.metrics))
        period = widen(period, row.period)
        break
      }
    }
  }
  return { perAd, matchedRowCount, unmatched, period }
}

type AdMatch =
  { status: 'matched'; adId: string } | { status: Exclude<UnmatchedRow['outcome'], 'invalid_row'> }

/** Our Ad ID first, since names can repeat; then the exported Ad name, then Google's ad group. */
function matchAd(keys: RowKeys, index: AdIndex, platform: Channel): AdMatch {
  const byId = index.byId.get(keys.adId.trim())
  if (byId)
    return byId.channel === platform ? { status: 'matched', adId: byId.id } : { status: 'wrong_platform' }
  for (const name of [keys.adName, keys.adGroup]) {
    if (!name) continue
    const named = index.byName.get(nameKey(name)) ?? []
    if (named.length === 0) continue
    const onPlatform = named.filter((ad) => ad.channel === platform)
    if (onPlatform.length === 1 && onPlatform[0]) return { status: 'matched', adId: onPlatform[0].id }
    return onPlatform.length > 1 ? { status: 'ambiguous_ad' } : { status: 'wrong_platform' }
  }
  return { status: 'no_matching_ad' }
}

function addMetrics(total: RowMetrics | undefined, row: RowMetrics): RowMetrics {
  if (!total) return row
  return {
    impressions: total.impressions + row.impressions,
    clicks: total.clicks + row.clicks,
    spendCents: total.spendCents + row.spendCents,
    conversions: total.conversions + row.conversions,
  }
}

function widen(period: Period, row: Period): Period {
  if (row.status === 'not_stated') return period
  if (period.status === 'not_stated') return row
  return {
    status: 'stated',
    from: row.from < period.from ? row.from : period.from,
    to: row.to > period.to ? row.to : period.to,
  }
}

async function storeImport(
  actor: Actor,
  input: { fileName: string; platform: Channel; rows: readonly PerformanceRow[]; matched: MatchedRows },
): Promise<string> {
  const { matched } = input
  return db.transaction(async (tx) => {
    const [stored] = await tx
      .insert(performanceImports)
      .values({
        organizationId: actor.organizationId,
        platform: input.platform,
        fileName: input.fileName,
        rowCount: input.rows.filter((row) => row.status !== 'total').length,
        matchedRowCount: matched.matchedRowCount,
        matchedAdCount: matched.perAd.size,
        totalRowCount: input.rows.filter((row) => row.status === 'total').length,
        unmatchedRows: matched.unmatched,
        periodFrom: matched.period.status === 'stated' ? matched.period.from : null,
        periodTo: matched.period.status === 'stated' ? matched.period.to : null,
        createdById: actor.userId,
      })
      .returning({ id: performanceImports.id })
    if (!stored) throw new Error('Insert returned no row')
    await tx.insert(adPerformance).values(
      [...matched.perAd].map(([adId, metrics]) => ({
        organizationId: actor.organizationId,
        importId: stored.id,
        adId,
        ...metrics,
      })),
    )
    await tx.insert(auditLog).values({
      organizationId: actor.organizationId,
      actorKind: 'member',
      actorId: actor.userId,
      action: 'performance_imported',
      subjectType: 'performance_import',
      subjectId: stored.id,
      details: {
        platform: input.platform,
        fileName: input.fileName,
        matchedAdCount: matched.perAd.size,
        unmatchedRowCount: matched.unmatched.length,
      },
    })
    return stored.id
  })
}

// ---------------------------------------------------------------------------------------------------------
// Queries

export type Rate = { status: 'measured'; value: number } | { status: 'no_impressions' }
export type CostPerAction = { status: 'measured'; cents: number } | { status: 'no_conversions' }
export type Metrics = RowMetrics & { ctr: Rate; cpa: CostPerAction }

export type ImportSummary = {
  id: string
  platform: Channel
  fileName: string
  importedAt: Date
  importedBy: string
  rowCount: number
  matchedRowCount: number
  matchedAdCount: number
  totalRowCount: number
  unmatched: readonly UnmatchedRow[]
  period: Period
}

export type AdPerformanceView = {
  adId: string
  title: string
  brandName: string
  channel: Channel
  angle: AngleKey
  metrics: Metrics
  importedAt: Date
  period: Period
  /** The Ad got a new Ad Version after the import: its numbers describe earlier copy. */
  changedSinceImport: boolean
}

export type AngleKey = { status: 'brief'; angle: string } | { status: 'no_brief' }

export type AnglePerformanceView = { angle: AngleKey; adCount: number; metrics: Metrics }

export type RankedVariant = {
  variantId: string
  position: number
  title: string
  heuristic: HeuristicRank
  outcome: 'done' | 'done_with_findings'
  saved: { status: 'saved'; adId: string } | { status: 'not_saved' }
  performance: { status: 'measured'; metrics: Metrics } | { status: 'no_data' }
}

export type RunRanking = {
  runId: string
  brandName: string
  angle: string
  channel: Channel
  createdAt: Date
  /** `measured` once any of the run's saved Ads has performance data; Variants with data rank first. */
  basis: 'heuristics' | 'measured'
  variants: readonly RankedVariant[]
}

export type PerformanceView = {
  canImport: boolean
  adCount: number
  latestImport: { status: 'none' } | { status: 'imported'; summary: ImportSummary }
  ads: readonly AdPerformanceView[]
  angles: readonly AnglePerformanceView[]
  rankings: readonly RunRanking[]
}

export async function getPerformance(actor: Actor): Promise<Result<PerformanceView, PerformanceReason>> {
  const [adCount, latestImport, adViews] = await Promise.all([
    countAds(actor),
    getLatestImport(actor),
    getAdPerformance(actor),
  ])
  const measured = new Map(adViews.map((view) => [view.adId, view.metrics]))
  return ok({
    canImport: canImport(actor),
    adCount,
    latestImport: latestImport ? { status: 'imported', summary: latestImport } : { status: 'none' },
    ads: adViews,
    angles: groupByAngle(adViews),
    rankings: await getRankings(actor, measured),
  })
}

async function countAds(actor: Actor): Promise<number> {
  const rows = await db.select({ id: ads.id }).from(ads).where(eq(ads.organizationId, actor.organizationId))
  return rows.length
}

async function getLatestImport(actor: Actor): Promise<ImportSummary | undefined> {
  const [row] = await db
    .select({ entry: performanceImports, importedBy: user.name })
    .from(performanceImports)
    .innerJoin(user, eq(user.id, performanceImports.createdById))
    .where(eq(performanceImports.organizationId, actor.organizationId))
    .orderBy(desc(performanceImports.createdAt))
    .limit(1)
  if (!row) return undefined
  const { entry } = row
  return {
    id: entry.id,
    platform: entry.platform,
    fileName: entry.fileName,
    importedAt: entry.createdAt,
    importedBy: row.importedBy,
    rowCount: entry.rowCount,
    matchedRowCount: entry.matchedRowCount,
    matchedAdCount: entry.matchedAdCount,
    totalRowCount: entry.totalRowCount,
    unmatched: entry.unmatchedRows,
    period: storedPeriod(entry),
  }
}

/** Each Ad's metrics from the newest import that matched it, with its current title and Brief's angle. */
async function getAdPerformance(actor: Actor): Promise<AdPerformanceView[]> {
  const rows = await db
    .select({
      metrics: adPerformance,
      entry: performanceImports,
      ad: ads,
      brandName: brands.name,
      angle: briefs.angle,
      fields: adVersions.fields,
      versionCreatedAt: adVersions.createdAt,
    })
    .from(adPerformance)
    .innerJoin(performanceImports, eq(performanceImports.id, adPerformance.importId))
    .innerJoin(ads, eq(ads.id, adPerformance.adId))
    .innerJoin(brands, eq(brands.id, ads.brandId))
    .innerJoin(
      adVersions,
      and(eq(adVersions.adId, ads.id), eq(adVersions.versionNumber, ads.currentVersionNumber)),
    )
    .leftJoin(briefs, eq(briefs.id, ads.briefId))
    .where(eq(adPerformance.organizationId, actor.organizationId))
    .orderBy(desc(performanceImports.createdAt))
  const seen = new Set<string>()
  const views: AdPerformanceView[] = []
  for (const row of rows) {
    if (seen.has(row.ad.id)) continue
    seen.add(row.ad.id)
    const period = storedPeriod(row.entry)
    views.push({
      adId: row.ad.id,
      title: adTitle(row.fields),
      brandName: row.brandName,
      channel: row.ad.channel,
      angle: row.angle ? { status: 'brief', angle: row.angle } : { status: 'no_brief' },
      metrics: withRates(row.metrics),
      importedAt: row.entry.createdAt,
      period,
      changedSinceImport: row.versionCreatedAt > row.entry.createdAt,
    })
  }
  return views.sort((a, b) => rateValue(b.metrics.ctr) - rateValue(a.metrics.ctr))
}

function groupByAngle(views: readonly AdPerformanceView[]): AnglePerformanceView[] {
  const groups = new Map<string, { angle: AngleKey; adCount: number; metrics: RowMetrics }>()
  for (const view of views) {
    const key = view.angle.status === 'brief' ? nameKey(view.angle.angle) : ''
    const group = groups.get(key)
    groups.set(key, {
      angle: group?.angle ?? view.angle,
      adCount: (group?.adCount ?? 0) + 1,
      metrics: addMetrics(group?.metrics, view.metrics),
    })
  }
  return [...groups.values()]
    .map((group) => ({ ...group, metrics: withRates(group.metrics) }))
    .sort((a, b) => rateValue(b.metrics.ctr) - rateValue(a.metrics.ctr))
}

async function getRankings(actor: Actor, measured: ReadonlyMap<string, Metrics>): Promise<RunRanking[]> {
  const runs = await db
    .select({ run: variantRuns, brief: briefs, brandName: brands.name })
    .from(variantRuns)
    .innerJoin(briefs, eq(briefs.id, variantRuns.briefId))
    .innerJoin(brands, eq(brands.id, briefs.brandId))
    .where(eq(variantRuns.organizationId, actor.organizationId))
    .orderBy(desc(variantRuns.createdAt))
    .limit(RANKED_RUNS_SHOWN)
  if (runs.length === 0) return []
  const rows = await db
    .select()
    .from(variants)
    .where(
      and(
        inArray(
          variants.runId,
          runs.map(({ run }) => run.id),
        ),
        inArray(variants.state, ['done', 'done_with_findings']),
      ),
    )
  return runs
    .map(({ run, brief, brandName }) => {
      const ranked = rows
        .filter((row) => row.runId === run.id)
        .flatMap((row) => rankedVariant(row, brief.channel, measured))
      return {
        runId: run.id,
        brandName,
        angle: brief.angle,
        channel: brief.channel,
        createdAt: run.createdAt,
        basis: ranked.some((variant) => variant.performance.status === 'measured')
          ? ('measured' as const)
          : ('heuristics' as const),
        variants: ranked.sort(compareRanked),
      }
    })
    .filter((ranking) => ranking.variants.length > 0)
}

function rankedVariant(
  row: typeof variants.$inferSelect,
  channel: Channel,
  measured: ReadonlyMap<string, Metrics>,
): RankedVariant[] {
  if (!row.fields || (row.state !== 'done' && row.state !== 'done_with_findings')) return []
  const metrics = row.adId ? measured.get(row.adId) : undefined
  return [
    {
      variantId: row.id,
      position: row.position,
      title: adTitle(row.fields),
      heuristic: rankByHeuristics({ channel, fields: row.fields, outcome: row.state }),
      outcome: row.state,
      saved: row.adId ? { status: 'saved', adId: row.adId } : { status: 'not_saved' },
      performance: metrics ? { status: 'measured', metrics } : { status: 'no_data' },
    },
  ]
}

/** Measured Variants first by CTR, then the rest by heuristic score, then in generated order. */
function compareRanked(a: RankedVariant, b: RankedVariant): number {
  const aCtr = a.performance.status === 'measured' ? rateValue(a.performance.metrics.ctr) : -1
  const bCtr = b.performance.status === 'measured' ? rateValue(b.performance.metrics.ctr) : -1
  return bCtr - aCtr || b.heuristic.score - a.heuristic.score || a.position - b.position
}

function withRates(metrics: RowMetrics): Metrics {
  const { impressions, clicks, spendCents, conversions } = metrics
  return {
    impressions,
    clicks,
    spendCents,
    conversions,
    ctr: impressions > 0 ? { status: 'measured', value: clicks / impressions } : { status: 'no_impressions' },
    cpa:
      conversions > 0
        ? { status: 'measured', cents: Math.round(spendCents / conversions) }
        : { status: 'no_conversions' },
  }
}

function rateValue(rate: Rate): number {
  return rate.status === 'measured' ? rate.value : 0
}

function storedPeriod(entry: { periodFrom: string | null; periodTo: string | null }): Period {
  return entry.periodFrom && entry.periodTo
    ? { status: 'stated', from: entry.periodFrom, to: entry.periodTo }
    : { status: 'not_stated' }
}

// ---------------------------------------------------------------------------------------------------------

const IMPORT_ROLES = new Set<Actor['role']>(['marketer', 'admin'])

function canImport(actor: Actor): boolean {
  return IMPORT_ROLES.has(actor.role)
}
