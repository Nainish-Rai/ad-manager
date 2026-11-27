import Link from 'next/link'
import type { ReactNode } from 'react'

import type { LabelingBoard, LabelingProgress } from '@/server/services/evals'
import {
  COMPLIANT_TARGET,
  LABELING_FILTERS,
  VIOLATIVE_TARGET,
  type LabelingFilter,
} from '@/server/services/evals/targets'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { cn } from '@/ui/utils'

import { AsyncView, type AsyncState } from '../../shared/async-view'
import { Notice } from '../../shared/notice'
import { Screen } from '../../shared/screen'
import { BuildSetButton, ExportControls, PrelabelPoller, RetryFailedButton } from './board-controls'
import { ExampleCard } from './example-card'
import { FILTER_LABELS, SPOT_CHECK_COPY } from './labeling-copy'

/** Operators review the AI-labeled eval set: Accept, Fix or Reject each example, then export the reviewed ones. */
export function LabelingScreen({
  state,
  filter = 'all',
  retry,
}: {
  state: AsyncState<LabelingBoard>
  filter?: LabelingFilter
  retry?: ReactNode
}) {
  return (
    <Screen
      title="Eval labeling"
      description="150 examples for the compliance eval set: claims quoted in FDA letters and compliant rewrites, AI pre-labeled and checked here."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{ title: 'No examples yet', detail: 'Build the set from the scraped FDA letters.' }}
      >
        {(board) => <Board board={board} filter={filter} />}
      </AsyncView>
    </Screen>
  )
}

function Board({ board, filter }: { board: LabelingBoard; filter: LabelingFilter }) {
  switch (board.status) {
    case 'nothing_scraped':
      return (
        <Card className="flex flex-col gap-2 px-4 py-4">
          <p className="text-foreground font-medium">No FDA letters scraped yet</p>
          <p className="text-muted-foreground text-sm">
            The violative examples are claims quoted in FDA letters. Run the scraper on{' '}
            <Link href="/fda-letters" className="underline underline-offset-2">
              FDA letters
            </Link>{' '}
            or with <code>pnpm scrape:fda</code>, then come back to build the set.
          </p>
        </Card>
      )
    case 'not_built':
      return (
        <Card className="flex flex-col items-start gap-3 px-4 py-4">
          <p className="text-foreground font-medium">The eval set is not built yet</p>
          <p className="text-muted-foreground text-sm">
            {board.quotesAvailable} quoted claims are available. Building picks {VIOLATIVE_TARGET} spread
            across violation types, writes {COMPLIANT_TARGET} compliant rewrites and pre-labels them with AI.
          </p>
          <BuildSetButton label="Build eval set" />
        </Card>
      )
    case 'built':
      return (
        <div className="flex flex-col gap-4">
          <ProgressCard progress={board.progress} total={board.total} />
          <FilterTabs current={filter} />
          {board.items.length === 0 ? (
            <p className="text-muted-foreground text-sm">No examples match “{FILTER_LABELS[filter]}”.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {board.items.map((item) => (
                <ExampleCard key={item.id} example={item} />
              ))}
            </div>
          )}
        </div>
      )
  }
}

function ProgressCard({ progress, total }: { progress: LabelingProgress; total: number }) {
  const spotCheck = SPOT_CHECK_COPY[progress.spotCheck]
  const { shortfall } = progress
  const short = shortfall.violative + shortfall.compliant
  return (
    <Card className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Stat
          label="Reviewed"
          value={`${progress.accepted + progress.fixed} of ${total - progress.rejected}`}
        />
        <Stat label="Violative" value={`${progress.violative} / ${VIOLATIVE_TARGET}`} />
        <Stat label="Compliant" value={`${progress.compliant} / ${COMPLIANT_TARGET}`} />
        <Stat label="Owner queue" value={`${progress.queuedReviewed} of ${progress.queued}`} />
        <Badge variant={spotCheck.tone}>{spotCheck.label}</Badge>
      </div>
      <p className="text-muted-foreground text-sm">
        {progress.accepted} accepted · {progress.fixed} fixed · {progress.rejected} rejected ·{' '}
        {progress.unreviewed} unreviewed
      </p>
      {progress.prelabeling > 0 ? (
        <Notice tone="info">
          Pre-labeling running: {progress.prelabeling} examples waiting for the AI. This page refreshes on its
          own.
          <PrelabelPoller />
        </Notice>
      ) : null}
      {progress.failed > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="destructive">
            Pre-labeling failed for {progress.failed} examples. Retry them, or Fix them by hand.
          </Notice>
          <RetryFailedButton />
        </div>
      ) : null}
      {short > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="warning">
            The set is {short} short of 150 after rejections ({shortfall.violative} violative,{' '}
            {shortfall.compliant} compliant).{' '}
            {shortfall.violative > 0 && shortfall.quotesLeft === 0 ? (
              <>
                No unused letter quotes are left:{' '}
                <Link href="/fda-letters" className="underline underline-offset-2">
                  scrape more letters
                </Link>{' '}
                first.
              </>
            ) : (
              `${shortfall.quotesLeft} unused letter quotes can fill it.`
            )}
          </Notice>
          <BuildSetButton label="Top up the set" />
        </div>
      ) : null}
      <ExportControls />
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-foreground text-lg font-medium tabular-nums">{value}</span>
    </div>
  )
}

function FilterTabs({ current }: { current: LabelingFilter }) {
  return (
    <nav aria-label="Filter examples" className="flex flex-wrap gap-1">
      {LABELING_FILTERS.map((filter) => (
        <Link
          key={filter}
          href={filter === 'all' ? '/admin/labeling' : `/admin/labeling?filter=${filter}`}
          aria-current={filter === current ? 'page' : undefined}
          className={cn(
            'text-muted-foreground hover:bg-foreground/5 hover:text-foreground rounded-md px-2.5 py-1 text-sm',
            filter === current && 'bg-foreground/7 text-foreground',
          )}
        >
          {FILTER_LABELS[filter]}
        </Link>
      ))}
    </nav>
  )
}
