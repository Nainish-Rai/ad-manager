import Link from 'next/link'
import type { ReactNode } from 'react'

import type { DigestRunView, InboxFilters, InboxView } from '@/server/services/notifications'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { cn } from '@/ui/utils'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { digestRunCopy } from './copy'
import { formatPeriod } from './format'
import { MarkAllReadButton } from './mark-read-button'
import { NotificationCard } from './notification-card'

const ALL: InboxFilters = { show: 'all' }

export function InboxScreen({
  state = { status: 'empty' },
  filters = ALL,
  digests,
  retry,
}: {
  state?: AsyncState<InboxView>
  filters?: InboxFilters
  /** Shown with the empty state too, so a Reviewer sees which days were decided without a digest. */
  digests?: InboxView['digests']
  retry?: ReactNode
}) {
  return (
    <Screen
      title="Inbox"
      description="Reviews to do, decisions on your Ads, and digests of Regulatory Updates that match them."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No notifications yet',
          detail:
            'You are told here when an Ad is sent for your Review, when a Reviewer decides on your Ad, and when an approved Ad needs re-review.',
        }}
      >
        {(view) => (
          <div className="flex flex-col gap-4">
            <InboxToolbar view={view} filters={filters} />
            <NotificationList view={view} filters={filters} />
            <DigestPanel digests={view.digests} />
          </div>
        )}
      </AsyncView>
      {state.status === 'empty' && digests ? <DigestPanel digests={digests} /> : null}
    </Screen>
  )
}

function InboxToolbar({ view, filters }: { view: InboxView; filters: InboxFilters }) {
  const unreadShown = view.notifications.filter((notification) => !notification.read).map(({ id }) => id)
  return (
    <div className="flex flex-wrap items-center gap-3">
      <nav aria-label="Show" className="flex gap-1">
        <FilterLink href="/inbox" active={filters.show === 'all'}>
          All
        </FilterLink>
        <FilterLink href="/inbox?show=unread" active={filters.show === 'unread'}>
          Unread · {view.unreadCount}
        </FilterLink>
      </nav>
      <div className="ml-auto">
        {unreadShown.length > 0 ? <MarkAllReadButton notificationIds={unreadShown} /> : null}
      </div>
    </div>
  )
}

function FilterLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'text-muted-foreground hover:text-foreground rounded-md px-2.5 py-1 text-sm',
        active && 'bg-foreground/7 text-foreground',
      )}
    >
      {children}
    </Link>
  )
}

function NotificationList({ view, filters }: { view: InboxView; filters: InboxFilters }) {
  if (view.notifications.length === 0) {
    return (
      <Card className="text-muted-foreground px-4 py-8 text-center text-sm">
        {filters.show === 'unread'
          ? 'You are all caught up: every notification is read.'
          : 'No notifications to show.'}
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {view.notifications.map((notification) => (
        <NotificationCard key={notification.id} notification={notification} />
      ))}
    </div>
  )
}

/** Which digest periods were decided: proves a day without matches produced no daily digest. */
function DigestPanel({ digests }: { digests: InboxView['digests'] }) {
  if (digests.status === 'not_a_recipient') return null
  return (
    <section className="flex flex-col gap-2" aria-labelledby="digest-heading">
      <h2 id="digest-heading" className="text-foreground text-sm font-medium">
        Digests
      </h2>
      <p className="text-muted-foreground text-sm">
        A daily digest goes out only for a day (UTC) whose Regulatory Updates match your Ads; otherwise you
        get a weekly summary. Digest emails are written to the server console locally.
      </p>
      {digests.recentRuns.length === 0 ? (
        <Card className="text-muted-foreground px-4 py-4 text-sm">
          No digest period has ended since your Organization was created.
        </Card>
      ) : (
        <Card className="divide-y">
          {digests.recentRuns.map((run) => (
            <DigestRunRow key={`${run.kind}|${run.periodKey}`} run={run} />
          ))}
        </Card>
      )}
    </section>
  )
}

function DigestRunRow({ run }: { run: DigestRunView }) {
  const copy = digestRunCopy(run)
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
      <span className="text-foreground w-32 tabular-nums">{formatPeriod(run.periodKey)}</span>
      <Badge variant={copy.tone}>{copy.label}</Badge>
      <span className="text-muted-foreground">{copy.detail}</span>
    </div>
  )
}
