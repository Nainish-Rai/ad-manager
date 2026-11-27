import Link from 'next/link'

import type { DigestUpdate, NotificationContent, NotificationView } from '@/server/services/notifications'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { cn } from '@/ui/utils'

import { SOURCE_LABELS } from '../radar/copy'
import { KIND_COPY } from './copy'
import { formatDateTime, formatPeriod } from './format'
import { MarkReadButton } from './mark-read-button'

const LINK_CLASS = 'text-foreground font-medium underline-offset-2 hover:underline'

/** One notification: what happened, to which Ad, and where to act on it. Unread ones carry a dot. */
export function NotificationCard({ notification }: { notification: NotificationView }) {
  const copy = KIND_COPY[notification.content.kind]
  return (
    <Card
      className={cn('flex flex-col gap-2 px-4 py-3', !notification.read && 'border-[var(--info)]/40')}
      aria-label={`${copy.label}${notification.read ? '' : ', unread'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {notification.read ? null : (
          <span aria-hidden className="size-2 rounded-full bg-[var(--info)]" data-testid="unread-dot" />
        )}
        <Badge variant={copy.tone}>{copy.label}</Badge>
        <span className="text-muted-foreground text-sm">{formatDateTime(notification.createdAt)}</span>
        <span className="text-muted-foreground text-sm">{notification.read ? '· Read' : '· Unread'}</span>
        {notification.read ? null : (
          <div className="ml-auto">
            <MarkReadButton notificationId={notification.id} />
          </div>
        )}
      </div>
      <Body content={notification.content} />
    </Card>
  )
}

function Body({ content }: { content: NotificationContent }) {
  switch (content.kind) {
    case 'review_requested':
      return (
        <p className="text-sm">
          {content.by ?? 'A Marketer'} sent{' '}
          <Link href={`/reviews/${content.ad.adVersionId}`} className={LINK_CLASS}>
            {content.ad.label}
          </Link>{' '}
          (Ad Version {content.ad.versionNumber}) for your Review.
        </p>
      )
    case 'changes_requested':
      return (
        <div className="flex flex-col gap-1 text-sm">
          <p>
            {content.by ?? 'A Reviewer'} requested changes to{' '}
            <Link href={`/ads/${content.ad.adId}`} className={LINK_CLASS}>
              {content.ad.label}
            </Link>{' '}
            (Ad Version {content.ad.versionNumber}).
          </p>
          {content.comment ? (
            <blockquote className="text-muted-foreground border-l-2 pl-3">{content.comment}</blockquote>
          ) : null}
        </div>
      )
    case 'approved':
      return (
        <div className="flex flex-col gap-1 text-sm">
          <p>
            <Link href={`/ads/${content.ad.adId}`} className={LINK_CLASS}>
              {content.ad.label}
            </Link>{' '}
            (Ad Version {content.ad.versionNumber}) was approved{content.by ? ` by ${content.by}` : ''}. It
            can be exported now.
          </p>
          {content.praise ? (
            <blockquote className="text-muted-foreground border-l-2 pl-3">{content.praise}</blockquote>
          ) : null}
        </div>
      )
    case 'needs_re_review':
      return (
        <div className="flex flex-col gap-1 text-sm">
          <p>
            A Rule Pack change found new Findings in the approved{' '}
            <Link href={`/ads/${content.ad.adId}`} className={LINK_CLASS}>
              {content.ad.label}
            </Link>
            . It needs re-review and cannot be exported until it is re-checked.
          </p>
          {content.newFindings.length > 0 ? (
            <ul className="text-muted-foreground list-disc pl-5">
              {content.newFindings.map((finding) => (
                <li key={`${finding.ruleCode}|${finding.text}`}>
                  <span className="font-mono text-xs">{finding.ruleCode}</span> “{finding.text}”
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )
    case 'daily_digest':
      return (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            {content.updates.length} Regulatory {content.updates.length === 1 ? 'Update' : 'Updates'} stored
            on {formatPeriod(content.day)} {content.updates.length === 1 ? 'matches' : 'match'} wording your
            Ads use.
          </p>
          <ul className="flex flex-col gap-2">
            {content.updates.map((update) => (
              <DigestUpdateItem key={update.id} update={update} />
            ))}
          </ul>
          <EmailNote to={content.email.to} />
        </div>
      )
    case 'weekly_summary':
      return (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            No Regulatory Update matched your Ads from {formatPeriod(content.from)} to{' '}
            {formatPeriod(content.to)}. {content.counts.regulatoryUpdates}{' '}
            {content.counts.regulatoryUpdates === 1 ? 'was' : 'were'} stored.
          </p>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
            <Count label="Sent to review" value={content.counts.sentToReview} />
            <Count label="Approved" value={content.counts.approved} />
            <Count label="Changes requested" value={content.counts.changesRequested} />
            <Count label="Flagged for re-review" value={content.counts.flaggedForReReview} />
            <Count label="Waiting for review now" value={content.counts.waitingForReview} />
            <Count label="Needs re-review now" value={content.counts.needsReReview} />
          </dl>
          <EmailNote to={content.email.to} />
        </div>
      )
    case 'unreadable':
      return (
        <p className="text-muted-foreground text-sm">
          This notification was saved in an older format and can no longer be shown.
        </p>
      )
  }
}

function DigestUpdateItem({ update }: { update: DigestUpdate }) {
  return (
    <li className="flex flex-col gap-1 rounded-md border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{SOURCE_LABELS[update.source]}</Badge>
        <a href={update.url} target="_blank" rel="noreferrer" className={LINK_CLASS}>
          {update.title}
        </a>
      </div>
      <ul className="text-muted-foreground">
        {update.ads.map((ad) => (
          <li key={ad.adId}>
            <Link href={`/ads/${ad.adId}`} className="underline-offset-2 hover:underline">
              {ad.label}
            </Link>{' '}
            uses “{ad.matched}”
          </li>
        ))}
      </ul>
    </li>
  )
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-foreground tabular-nums">{value}</dd>
    </div>
  )
}

/** Locally the digest email is written to the server console, never sent. */
function EmailNote({ to }: { to: string[] }) {
  return (
    <p className="text-muted-foreground text-xs">
      {to.length > 0
        ? `Email to ${to.join(', ')} logged to the server console (email is not sent locally).`
        : 'No Reviewer or Admin to email.'}
    </p>
  )
}
