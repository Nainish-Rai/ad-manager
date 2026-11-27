import Link from 'next/link'

import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import type { RankedVariant, RunRanking } from '@/server/services/performance'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { formatCpa, formatCtr, formatDate, SIGNAL_LABELS } from './labels'

/** The newest runs' Variants in the order to try them: measured CTR once there is data, heuristics before. */
export function VariantRankings({ rankings }: { rankings: readonly RunRanking[] }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="ranking-heading">
      <h2 id="ranking-heading" className="text-foreground font-medium">
        Variants to try first
      </h2>
      {rankings.length === 0 ? (
        <Card className="text-muted-foreground flex flex-col items-center gap-2 px-6 py-10 text-center text-sm">
          <p className="text-foreground font-medium">No Variants yet</p>
          <p className="max-w-md">Generate Variants from a Brief in the Studio; they are ranked here.</p>
          <Button variant="outline" nativeButton={false} render={<Link href="/studio" />}>
            Go to Studio
          </Button>
        </Card>
      ) : (
        rankings.map((ranking) => <RunRankingCard key={ranking.runId} ranking={ranking} />)
      )}
    </section>
  )
}

function RunRankingCard({ ranking }: { ranking: RunRanking }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <Link href={`/studio?run=${ranking.runId}`} className="text-foreground font-medium hover:underline">
            {ranking.angle}
          </Link>
          <p className="text-muted-foreground text-xs">
            {ranking.brandName} · {CHANNEL_LABELS[ranking.channel]} · {formatDate(ranking.createdAt)}
          </p>
        </div>
        {ranking.basis === 'measured' ? (
          <Badge variant="success">Ranked by measured CTR</Badge>
        ) : (
          <Badge variant="info">Ranked by best-practice heuristics</Badge>
        )}
      </div>
      <ol className="flex flex-col gap-2">
        {ranking.variants.map((variant, index) => (
          <RankedVariantRow key={variant.variantId} variant={variant} rank={index + 1} />
        ))}
      </ol>
    </Card>
  )
}

function RankedVariantRow({ variant, rank }: { variant: RankedVariant; rank: number }) {
  return (
    <li className="flex gap-3 rounded-lg border px-3 py-2">
      <span className="text-muted-foreground w-5 shrink-0 text-sm tabular-nums">{rank}.</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-foreground text-sm font-medium">
            Variant {variant.position + 1}: {variant.title}
          </span>
          {variant.saved.status === 'saved' ? (
            <Link href={`/ads/${variant.saved.adId}`} className="text-xs underline underline-offset-2">
              Open Ad
            </Link>
          ) : (
            <span className="text-muted-foreground text-xs">Not saved as an Ad</span>
          )}
        </div>
        {variant.performance.status === 'measured' ? (
          <p className="text-foreground text-xs">
            CTR {formatCtr(variant.performance.metrics.ctr)} · CPA{' '}
            {formatCpa(variant.performance.metrics.cpa)}
          </p>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Score {variant.heuristic.score}:{' '}
          {variant.heuristic.signals.map((signal) => SIGNAL_LABELS[signal]).join(' · ')}
        </p>
      </div>
    </li>
  )
}
