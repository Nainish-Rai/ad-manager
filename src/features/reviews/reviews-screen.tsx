import Link from 'next/link'
import type { ReactNode } from 'react'

import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import type { QueueRisk, ReviewQueueItem } from '@/server/services/reviews-queries'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { SeverityBadge } from '../findings'
import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { DATE_TIME } from './labels'

export function ReviewsScreen({
  state = { status: 'empty' },
  retry,
}: {
  state?: AsyncState<readonly ReviewQueueItem[]>
  retry?: ReactNode
}) {
  return (
    <Screen title="Reviews" description="Ad Versions awaiting your Review, riskiest first.">
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No Ads are waiting for Review',
          detail: 'When a Marketer submits an Ad Version, it appears here sorted by Severity.',
        }}
      >
        {(items) => <ReviewQueue items={items} />}
      </AsyncView>
    </Screen>
  )
}

function ReviewQueue({ items }: { items: readonly ReviewQueueItem[] }) {
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground border-b text-xs">
          <tr>
            <th className="px-4 py-2 font-normal">Ad Version</th>
            <th className="px-4 py-2 font-normal">Severity</th>
            <th className="px-4 py-2 font-normal">Author</th>
            <th className="px-4 py-2 font-normal">Waiting since</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.adVersionId} className="border-b last:border-b-0">
              <td className="px-4 py-3">
                <Link
                  href={`/reviews/${item.adVersionId}`}
                  className="text-foreground font-medium hover:underline"
                >
                  {item.title}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {item.brandName} · {CHANNEL_LABELS[item.channel]} · Ad Version {item.versionNumber}
                </p>
              </td>
              <td className="px-4 py-3">
                <RiskCell risk={item.risk} />
              </td>
              <td className="px-4 py-3">
                <span className="text-foreground">{item.authorName}</span>
                {item.authoredByYou ? (
                  <p className="text-muted-foreground text-xs">You wrote this; another Reviewer decides.</p>
                ) : null}
              </td>
              <td className="text-muted-foreground px-4 py-3 text-xs">
                {DATE_TIME.format(item.waitingSince)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function RiskCell({ risk }: { risk: QueueRisk }) {
  switch (risk.status) {
    case 'findings':
      return (
        <span className="flex items-center gap-2">
          <SeverityBadge severity={risk.worst} />
          <span className="text-muted-foreground text-xs">
            {risk.count} {risk.count === 1 ? 'Finding' : 'Findings'}
          </span>
        </span>
      )
    case 'no_findings':
      return <Badge variant="success">No Findings</Badge>
    case 'not_checked':
      return <span className="text-muted-foreground text-xs">No completed full Check</span>
  }
}
