import Link from 'next/link'

import type { RadarUpdateView } from '@/server/services/radar'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { SOURCE_LABELS } from './copy'
import { formatDate } from './format'

/** One Regulatory Update: source, AI summary, the Ads it may affect and any sources clustered into it. */
export function UpdateCard({ update }: { update: RadarUpdateView }) {
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{SOURCE_LABELS[update.source]}</Badge>
        {update.cluster.length > 0 ? (
          <Badge variant="info">Clustered · {update.cluster.length + 1} sources</Badge>
        ) : null}
        {update.watched ? <Badge variant="info">Watched</Badge> : null}
        <span className="text-muted-foreground text-sm">{formatDate(update.publishedAt)}</span>
      </div>
      <a
        href={update.url}
        target="_blank"
        rel="noreferrer"
        className="text-foreground font-medium underline-offset-2 hover:underline"
      >
        {update.title}
      </a>
      <Summary update={update} />
      <AffectedAds update={update} />
      {update.cluster.length > 0 ? <ClusterMembers update={update} /> : null}
    </Card>
  )
}

function Summary({ update }: { update: RadarUpdateView }) {
  if (update.failure === 'parse_failed' || update.failure === 'no_extractable_text') {
    return (
      <p className="text-muted-foreground text-sm">
        <Badge variant="warning">Not readable</Badge> The source page could not be read; open it to read it
        yourself.
      </p>
    )
  }
  switch (update.summary.status) {
    case 'ready':
      return <p className="text-foreground text-sm">{update.summary.text}</p>
    case 'pending':
      return (
        <p className="text-muted-foreground text-sm">
          <Badge variant="secondary">Summary pending</Badge> The AI summary has not been written yet (or the
          model was unavailable); the next ingest tries again.
        </p>
      )
  }
}

function AffectedAds({ update }: { update: RadarUpdateView }) {
  switch (update.affectedAds.status) {
    case 'none':
      return (
        <p className="text-muted-foreground text-sm">None of your Ads use wording this update mentions.</p>
      )
    case 'some':
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-foreground text-sm font-medium">
            <Badge variant="warning">
              May affect {update.affectedAds.ads.length} {update.affectedAds.ads.length === 1 ? 'Ad' : 'Ads'}
            </Badge>
          </p>
          <ul className="flex flex-col gap-1">
            {update.affectedAds.ads.map((ad) => (
              <li key={ad.adId} className="text-sm">
                <Link href={`/ads/${ad.adId}`} className="text-foreground underline underline-offset-2">
                  {ad.label}
                </Link>{' '}
                <span className="text-muted-foreground">
                  (version {ad.versionNumber}) matches “{ad.matched}”
                </span>
              </li>
            ))}
          </ul>
        </div>
      )
  }
}

function ClusterMembers({ update }: { update: RadarUpdateView }) {
  return (
    <div className="flex flex-col gap-1 border-t pt-2">
      <p className="text-muted-foreground text-xs">Also reported as:</p>
      <ul className="flex flex-col gap-1">
        {update.cluster.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">{SOURCE_LABELS[member.source]}</Badge>
            <a href={member.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {member.title}
            </a>
            <span className="text-muted-foreground">{formatDate(member.publishedAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
