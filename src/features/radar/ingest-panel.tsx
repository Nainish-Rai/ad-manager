import type { IngestRunView, RadarView } from '@/server/services/radar'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { Notice } from '../shared/notice'
import { AutoRefresh } from './auto-refresh'
import { feedOutcomeCopy, RUN_STATE_COPY, TRIGGER_LABELS } from './copy'
import { formatDateTime } from './format'
import { RunIngestButton } from './run-ingest-button'

/** The latest ingest run: running, nothing new, some sources failed, or what it added. */
export function IngestPanel({ view }: { view: RadarView }) {
  const run = view.latestRun.status === 'run' ? view.latestRun.run : undefined
  const running = run?.state === 'running'
  return (
    <Card className="flex flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-foreground text-base font-medium">Daily ingest</h2>
          <p className="text-muted-foreground text-sm">
            {run
              ? `Last run started ${formatDateTime(run.startedAt)} (${TRIGGER_LABELS[run.trigger]}).`
              : 'No ingest has run yet.'}
          </p>
        </div>
        {view.canRunIngest ? <RunIngestButton running={running} /> : null}
      </div>
      {run ? <RunReport run={run} /> : null}
      {running ? <AutoRefresh /> : null}
    </Card>
  )
}

function RunReport({ run }: { run: IngestRunView }) {
  const failed = run.feeds.filter((feed) => feed.outcome.status === 'failed')
  return (
    <div className="flex flex-col gap-3">
      <RunHeadline run={run} failedFeeds={failed.length} />
      <ul className="flex flex-col gap-1.5" aria-label="Sources in this run">
        {run.feeds.map((feed) => {
          const copy = feedOutcomeCopy(feed)
          return (
            <li key={feed.feed} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={copy.tone}>{copy.label}</Badge>
              <span className="text-foreground">{feed.label}</span>
              <span className="text-muted-foreground">{copy.detail}</span>
            </li>
          )
        })}
        {run.state === 'running'
          ? run.pendingFeeds.map((label) => (
              <li key={label} className="text-muted-foreground flex items-center gap-2 text-sm">
                <Spinner aria-hidden className="size-3.5" /> {label}: waiting
              </li>
            ))
          : null}
      </ul>
    </div>
  )
}

function RunHeadline({ run, failedFeeds }: { run: IngestRunView; failedFeeds: number }) {
  const state = RUN_STATE_COPY[run.state]
  switch (run.state) {
    case 'running':
      return (
        <p className="text-foreground flex items-center gap-2 text-sm" aria-live="polite">
          <Spinner aria-hidden /> Ingest running: {run.feeds.length} of{' '}
          {run.feeds.length + run.pendingFeeds.length} sources read. You can leave this page; the run
          continues.
        </p>
      )
    case 'interrupted':
      return (
        <Notice tone="warning">
          <Badge variant={state.tone}>{state.label}</Badge> The last run stopped before finishing (the server
          restarted). Run the ingest again.
        </Notice>
      )
    case 'failed':
      return (
        <Notice tone="destructive">
          Every source failed on the last run. Updates already stored are still listed below.
        </Notice>
      )
    case 'completed':
    case 'completed_with_failures':
      return (
        <div className="flex flex-col gap-2">
          {failedFeeds > 0 ? (
            <Notice tone="warning">
              {failedFeeds === 1 ? '1 source failed' : `${failedFeeds} sources failed`}; the others were read
              and their updates stored.
            </Notice>
          ) : null}
          {run.added === 0 ? (
            <Notice tone="info">
              Nothing new today. The run finished {formatDateTime(run.finishedAt ?? run.startedAt)} and found
              no new Regulatory Updates.
            </Notice>
          ) : (
            <p className="text-foreground text-sm">
              {run.added} new {run.added === 1 ? 'update' : 'updates'}; {run.summarized} summarized
              {run.summaryFailures > 0
                ? `, ${run.summaryFailures} ${run.summaryFailures === 1 ? 'summary' : 'summaries'} failed (retried next run)`
                : ''}
              {run.clustered > 0
                ? `; ${run.clustered} clustered with the same story from another source`
                : ''}
              .
            </p>
          )}
        </div>
      )
  }
}
