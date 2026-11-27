import Link from 'next/link'

import type { AdState } from '@/server/domain/states'
import type { AdListItem } from '@/server/services/ads-queries'
import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { VerdictBadge } from '../findings'
import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { AdStateBadge } from './ad-state-badge'
import { AD_STATE_LABELS } from './labels'
import type { AdListFilter } from './view-state'

const UPDATED = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function AdsScreen({
  state = { status: 'empty' },
  canCreate = false,
  filter = { status: 'all' },
}: {
  state?: AsyncState<readonly AdListItem[]>
  canCreate?: boolean
  filter?: AdListFilter
}) {
  const newAd = canCreate ? (
    <Button nativeButton={false} render={<Link href="/ads/new" />}>
      New Ad
    </Button>
  ) : undefined
  return (
    <Screen title="Ads" description="Every Ad, its current Ad Version and its Verdict per Layer.">
      {filter.status === 'state' ? <FilterBar state={filter.state} /> : null}
      {state.status === 'success' && newAd ? <div className="flex justify-end">{newAd}</div> : null}
      <AsyncView
        state={state}
        empty={
          filter.status === 'state'
            ? {
                title: `No Ads are ${AD_STATE_LABELS[filter.state].label}`,
                detail: 'Ads move here as their Checks and Reviews progress.',
                action: <ShowAll />,
              }
            : {
                title: 'No Ads yet',
                detail:
                  'Write a Meta or Google Ad by hand, or generate Variants in the Studio. Each appears here with its Verdict.',
                action: newAd,
              }
        }
      >
        {(items) => <AdTable items={items} />}
      </AsyncView>
    </Screen>
  )
}

function FilterBar({ state }: { state: AdState }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Showing</span>
      <AdStateBadge state={state} />
      <ShowAll />
    </div>
  )
}

function ShowAll() {
  return (
    <Link href="/ads" className="text-muted-foreground hover:text-foreground underline underline-offset-2">
      Show all Ads
    </Link>
  )
}

function AdTable({ items }: { items: readonly AdListItem[] }) {
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground border-b text-xs">
          <tr>
            <th className="px-4 py-2 font-normal">Ad</th>
            <th className="px-4 py-2 font-normal">State</th>
            <th className="px-4 py-2 font-normal">Verdict</th>
            <th className="px-4 py-2 font-normal">Updated</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-b last:border-b-0">
              <td className="px-4 py-3">
                <Link href={`/ads/${item.id}`} className="text-foreground font-medium hover:underline">
                  {item.title}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {item.brandName} · {CHANNEL_LABELS[item.channel]} · Ad Version {item.versionNumber}
                </p>
              </td>
              <td className="px-4 py-3">
                <AdStateBadge state={item.state} />
              </td>
              <td className="px-4 py-3">
                {item.overallVerdict.status === 'checked' ? (
                  <VerdictBadge verdict={item.overallVerdict.verdict} />
                ) : (
                  <span className="text-muted-foreground text-xs">Not checked</span>
                )}
              </td>
              <td className="text-muted-foreground px-4 py-3 text-xs">{UPDATED.format(item.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
