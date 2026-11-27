import Link from 'next/link'

import { CHANNEL_LABELS } from '@/server/services/ads-fields'
import type { RunSummary } from '@/server/services/studio'
import { cn } from '@/ui/utils'

const CREATED = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

/** Earlier runs of this Marketer, so a run left behind is one click away. */
export function RecentRuns({ runs, current }: { runs: readonly RunSummary[]; current: string | undefined }) {
  if (runs.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-muted-foreground text-xs font-medium">Recent Briefs</h2>
      <ul className="flex flex-col gap-1">
        {runs.map((run) => (
          <li key={run.id}>
            <Link
              href={`/studio?run=${run.id}`}
              aria-current={run.id === current ? 'page' : undefined}
              className={cn(
                'hover:bg-muted flex flex-col rounded-lg px-3 py-2 text-sm',
                run.id === current && 'bg-muted',
              )}
            >
              <span className="text-foreground truncate">{run.angle}</span>
              <span className="text-muted-foreground text-xs">
                {run.brandName} · {CHANNEL_LABELS[run.channel]} · {CREATED.format(run.createdAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
