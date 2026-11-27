import Link from 'next/link'
import type { ReactNode } from 'react'

import { AD_STATES, type AdState } from '@/server/domain/states'
import type { RadarUpdateView } from '@/server/services/radar'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { cn } from '@/ui/utils'

import { AD_STATE_LABELS } from '../ads/labels'
import { SOURCE_LABELS } from '../radar/copy'
import { formatDate } from '../radar/format'
import { AsyncView, type AsyncState } from '../shared/async-view'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import type { BlockedAd, DashboardView } from './view-state'

const MINE_ON_RADAR = '/radar?affects=mine'

export function DashboardScreen({
  state = { status: 'empty' },
  canOnboard = false,
  retry,
}: {
  state?: AsyncState<DashboardView>
  canOnboard?: boolean
  retry?: ReactNode
}) {
  return (
    <Screen
      title="Dashboard"
      description="What needs you today: Ads by state, pending Reviews and Regulatory Updates."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'Set up your Organization first',
          detail: canOnboard
            ? 'Scan your website, confirm a Product Profile and invite a Reviewer. Your Ads, Reviews and Regulatory Updates then show up here.'
            : 'An Admin has not finished onboarding yet. Once a Brand exists you can write Ads, and they show up here.',
          action: canOnboard ? (
            <Button nativeButton={false} render={<Link href="/onboarding" />}>
              Start onboarding
            </Button>
          ) : undefined,
        }}
      >
        {(view) => <Overview view={view} />}
      </AsyncView>
    </Screen>
  )
}

function Overview({ view }: { view: DashboardView }) {
  return (
    <div className="flex flex-col gap-8">
      {view.onboarding.status === 'unfinished' ? <ContinueOnboarding /> : null}
      <section aria-label="Needs attention" className="grid gap-3 sm:grid-cols-3">
        <StatTile href="/ads" label="Ads" count={view.totalAds} zero="No Ads yet" />
        {view.reviews.status === 'ready' ? (
          <StatTile
            href="/reviews"
            label="Reviews waiting"
            count={view.reviews.waiting}
            zero="Queue is clear"
            detail={reviewsDetail(view.reviews.waiting, view.reviews.waitingOnYou)}
            tone="info"
          />
        ) : null}
        <StatTile
          href="/ads?state=needs_re_review"
          label="Needs re-review"
          count={view.adsByState.needs_re_review}
          zero="Nothing flagged"
          detail="A Rule change touched these approved Ads."
          tone="warning"
        />
      </section>
      {view.reviews.status === 'ready' ? <BlockedForReview blocked={view.reviews.blocked} /> : null}
      <AdsByState view={view} />
      <RecentUpdates updates={view.updates} />
    </div>
  )
}

function ContinueOnboarding() {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-foreground font-medium">Finish setting up your Organization</span>
        <span className="text-muted-foreground text-sm">
          Confirm the Product Profile, add Approved Claims, invite a Reviewer and choose what the Radar
          watches.
        </span>
      </div>
      <Button nativeButton={false} render={<Link href="/onboarding" />}>
        Continue onboarding
      </Button>
    </Card>
  )
}

function reviewsDetail(waiting: number, waitingOnYou: number): string | undefined {
  if (waiting === waitingOnYou) return undefined
  return `${waiting - waitingOnYou} you wrote; another Reviewer decides those.`
}

function StatTile({
  href,
  label,
  count,
  zero,
  detail,
  tone,
}: {
  href: string
  label: string
  count: number
  zero: string
  detail?: string
  tone?: 'info' | 'warning'
}) {
  const attention = count > 0 && tone
  return (
    <Link
      href={href}
      className="group focus-visible:ring-ring/50 rounded-xl outline-none focus-visible:ring-3"
    >
      <Card
        className={cn(
          'group-hover:bg-muted/50 flex h-full flex-col gap-1 px-4 py-3 transition-colors',
          attention === 'warning' && 'border-[color-mix(in_oklab,var(--warning)_35%,var(--background))]',
          attention === 'info' && 'border-[color-mix(in_oklab,var(--info)_35%,var(--background))]',
        )}
      >
        <span className="text-muted-foreground text-sm">{label}</span>
        <Count value={count} className="text-2xl" />
        <span className="text-muted-foreground text-xs">{count === 0 ? zero : detail}</span>
      </Card>
    </Link>
  )
}

/** Numbers are set in mono so columns of counts line up. */
function Count({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        'font-mono tabular-nums',
        value === 0 ? 'text-muted-foreground' : 'text-foreground',
        className,
      )}
    >
      {value}
    </span>
  )
}

/** For Reviewers: Blocked Ads, each linking to its review screen where a wrong S1 can be dismissed. */
function BlockedForReview({ blocked }: { blocked: readonly BlockedAd[] }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-foreground text-base font-medium">
          Blocked — check for false positives <Count value={blocked.length} className="ml-1 text-sm" />
        </h2>
        <Link href="/ads?state=blocked" className="text-muted-foreground hover:text-foreground text-sm">
          All Blocked Ads
        </Link>
      </div>
      {blocked.length === 0 ? (
        <Card className="text-muted-foreground px-4 py-6 text-center text-sm">
          No Ads are Blocked. When an S1 Finding blocks one, it shows here so you can dismiss it if it is
          wrong.
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {blocked.map((ad) => (
              <li key={ad.id} className="border-b last:border-b-0">
                <Link
                  href={`/reviews/${ad.adVersionId}`}
                  className="hover:bg-muted/50 focus-visible:bg-muted/50 flex items-center justify-between gap-3 px-4 py-3 outline-none"
                >
                  <span className="flex flex-col">
                    <span className="text-foreground font-medium">{ad.title}</span>
                    <span className="text-muted-foreground text-xs">
                      {ad.brandName} · Ad Version{' '}
                      <span className="font-mono tabular-nums">{ad.versionNumber}</span>
                    </span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-sm">Review Findings</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  )
}

function AdsByState({ view }: { view: DashboardView }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader title="Ads by state" href="/ads" link="All Ads" />
      {view.totalAds === 0 ? (
        <Notice tone="info">
          No Ads yet.{' '}
          {view.canWriteAds ? (
            <>
              <Link href="/ads/new" className="underline underline-offset-2">
                Write one by hand
              </Link>{' '}
              or{' '}
              <Link href="/studio" className="underline underline-offset-2">
                generate Variants in the Studio
              </Link>
              ; each count below links to its list.
            </>
          ) : (
            'Marketers write them; each count below links to its list.'
          )}
        </Notice>
      ) : null}
      <Card className="overflow-hidden">
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
          {AD_STATES.map((state) => (
            <StateRow key={state} state={state} count={view.adsByState[state]} />
          ))}
        </ul>
      </Card>
    </section>
  )
}

function StateRow({ state, count }: { state: AdState; count: number }) {
  const { label, tone } = AD_STATE_LABELS[state]
  return (
    <li className="border-b sm:border-r">
      <Link
        href={`/ads?state=${state}`}
        className="hover:bg-muted/50 focus-visible:bg-muted/50 flex items-center justify-between gap-3 px-4 py-3 outline-none"
      >
        {count > 0 ? (
          <Badge variant={tone}>{label}</Badge>
        ) : (
          <span className="text-muted-foreground px-2 text-sm">{label}</span>
        )}
        <Count value={count} className="text-base" />
      </Link>
    </li>
  )
}

function RecentUpdates({ updates }: { updates: DashboardView['updates'] }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="Regulatory Updates affecting your Ads"
        href={MINE_ON_RADAR}
        link="Open the Radar"
      />
      <RecentUpdatesBody updates={updates} />
    </section>
  )
}

function RecentUpdatesBody({ updates }: { updates: DashboardView['updates'] }) {
  switch (updates.status) {
    case 'failed':
      return (
        <Notice tone="destructive">
          <span className="font-medium">Regulatory Updates could not be loaded.</span> Your Ad counts are
          current; reload to try again, or open the Radar.
        </Notice>
      )
    case 'ready':
      if (updates.recent.length === 0) {
        return (
          <Card className="text-muted-foreground px-4 py-6 text-center text-sm">
            No recent Regulatory Update mentions your Ads. The daily ingest checks every new one against them.
          </Card>
        )
      }
      return (
        <Card className="overflow-hidden">
          <ul>
            {updates.recent.map((update) => (
              <UpdateRow key={update.id} update={update} />
            ))}
          </ul>
          {updates.affecting > updates.recent.length ? (
            <Link
              href={MINE_ON_RADAR}
              className="text-muted-foreground hover:text-foreground block border-t px-4 py-2 text-sm"
            >
              <span className="font-mono tabular-nums">{updates.affecting - updates.recent.length}</span> more
              on the Radar
            </Link>
          ) : null}
        </Card>
      )
  }
}

function UpdateRow({ update }: { update: RadarUpdateView }) {
  const affected = update.affectedAds.status === 'some' ? update.affectedAds.ads : []
  return (
    <li className="flex flex-col gap-1.5 border-b px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{SOURCE_LABELS[update.source]}</Badge>
        <span className="text-muted-foreground font-mono text-xs tabular-nums">
          {formatDate(update.publishedAt)}
        </span>
      </div>
      <a
        href={update.url}
        target="_blank"
        rel="noreferrer"
        className="text-foreground font-medium underline-offset-2 hover:underline"
      >
        {update.title}
      </a>
      <p className="text-muted-foreground text-sm">
        May affect{' '}
        {affected.map((ad, index) => (
          <span key={ad.adId}>
            {index > 0 ? ', ' : null}
            <Link href={`/ads/${ad.adId}`} className="text-foreground underline-offset-2 hover:underline">
              {ad.label}
            </Link>
          </span>
        ))}
      </p>
    </li>
  )
}

function SectionHeader({ title, href, link }: { title: string; href: string; link: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-foreground text-base font-medium">{title}</h2>
      <Link href={href} className="text-muted-foreground hover:text-foreground text-sm">
        {link}
      </Link>
    </div>
  )
}
