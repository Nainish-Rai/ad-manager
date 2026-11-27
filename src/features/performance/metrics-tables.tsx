import Link from 'next/link'

import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import type { AdPerformanceView, AnglePerformanceView, Metrics } from '@/server/services/performance'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { angleLabel, formatCount, formatCpa, formatCtr, formatMoney, formatPeriod } from './labels'

const METRIC_HEADINGS = ['Impressions', 'Clicks', 'CTR', 'Spend', 'Conversions', 'CPA'] as const

/** Before any import: what to do to see numbers here. */
export function NoPerformanceData({ canImport }: { canImport: boolean }) {
  return (
    <Card className="text-muted-foreground flex flex-col items-center gap-1 px-6 py-10 text-center text-sm">
      <p className="text-foreground font-medium">No performance data yet</p>
      <p className="max-w-md">
        {canImport
          ? 'Run your exported Ads, then import the ad-level report above to see CTR and CPA per Ad and per angle. Until then, Variants below are ranked by best-practice heuristics.'
          : 'A Marketer or Admin imports performance CSVs. Until then, Variants below are ranked by best-practice heuristics.'}
      </p>
    </Card>
  )
}

export function AdMetricsTable({ ads }: { ads: readonly AdPerformanceView[] }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="per-ad-heading">
      <h2 id="per-ad-heading" className="text-foreground font-medium">
        Per Ad
      </h2>
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-4 py-2 font-normal">Ad</th>
              {METRIC_HEADINGS.map((heading) => (
                <th key={heading} className="px-4 py-2 text-right font-normal">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ads.map((ad) => (
              <tr key={ad.adId} className="border-b last:border-b-0">
                <td className="px-4 py-3">
                  <Link href={`/ads/${ad.adId}`} className="text-foreground font-medium hover:underline">
                    {ad.title}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {ad.brandName} · {CHANNEL_LABELS[ad.channel]} · {angleLabel(ad.angle)} ·{' '}
                    {formatPeriod(ad.period)}
                  </p>
                  {ad.changedSinceImport ? (
                    <Badge variant="warning" className="mt-1">
                      Edited since this import
                    </Badge>
                  ) : null}
                </td>
                <MetricCells metrics={ad.metrics} />
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  )
}

export function AngleMetricsTable({ angles }: { angles: readonly AnglePerformanceView[] }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="per-angle-heading">
      <h2 id="per-angle-heading" className="text-foreground font-medium">
        Per angle
      </h2>
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-4 py-2 font-normal">Angle</th>
              {METRIC_HEADINGS.map((heading) => (
                <th key={heading} className="px-4 py-2 text-right font-normal">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {angles.map((group) => (
              <tr key={angleLabel(group.angle)} className="border-b last:border-b-0">
                <td className="px-4 py-3">
                  <p className="text-foreground font-medium">{angleLabel(group.angle)}</p>
                  <p className="text-muted-foreground text-xs">
                    {group.adCount} {group.adCount === 1 ? 'Ad' : 'Ads'}
                  </p>
                </td>
                <MetricCells metrics={group.metrics} />
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  )
}

function MetricCells({ metrics }: { metrics: Metrics }) {
  const cells = [
    formatCount(metrics.impressions),
    formatCount(metrics.clicks),
    formatCtr(metrics.ctr),
    formatMoney(metrics.spendCents),
    formatCount(metrics.conversions),
    formatCpa(metrics.cpa),
  ]
  return cells.map((value, index) => (
    <td
      key={METRIC_HEADINGS[index]}
      className="text-foreground px-4 py-3 text-right whitespace-nowrap tabular-nums"
    >
      {value}
    </td>
  ))
}
