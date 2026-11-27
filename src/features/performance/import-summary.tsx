import type { ImportSummary } from '@/server/services/performance'
import { Card } from '@/ui/card'

import { Notice } from '../shared/notice'
import { formatDate, formatPeriod, PLATFORM_LABELS, UNMATCHED_OUTCOME_LABELS } from './labels'

/** The newest import: what it covered and, when only some rows matched, which rows did not count. */
export function ImportSummaryCard({ summary }: { summary: ImportSummary }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-foreground font-medium">Latest import</h2>
        <p className="text-muted-foreground text-sm">
          {summary.fileName} · {PLATFORM_LABELS[summary.platform]} · {formatPeriod(summary.period)} · imported{' '}
          {formatDate(summary.importedAt)} by {summary.importedBy}
        </p>
      </div>
      <p className="text-foreground text-sm">
        {summary.matchedRowCount} of {summary.rowCount} rows matched {summary.matchedAdCount}{' '}
        {summary.matchedAdCount === 1 ? 'Ad' : 'Ads'}.
        {summary.totalRowCount > 0
          ? ` ${summary.totalRowCount} total ${summary.totalRowCount === 1 ? 'row was' : 'rows were'} skipped so no Ad is counted twice.`
          : ''}
      </p>
      {summary.unmatched.length > 0 ? <UnmatchedRows summary={summary} /> : null}
    </Card>
  )
}

function UnmatchedRows({ summary }: { summary: ImportSummary }) {
  return (
    <div className="flex flex-col gap-2">
      <Notice tone="warning">
        <span className="font-medium">Partial match.</span> {summary.unmatched.length} of {summary.rowCount}{' '}
        rows did not count toward any Ad. Fix them in the CSV and import it again, or ignore Ads that are not
        from Ad Manager.
      </Notice>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Unmatched rows</caption>
          <thead className="text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-3 py-2 font-normal">Line</th>
              <th className="px-3 py-2 font-normal">Ad name or ID</th>
              <th className="px-3 py-2 font-normal">Why it did not count</th>
            </tr>
          </thead>
          <tbody>
            {summary.unmatched.map((row) => (
              <tr key={row.line} className="border-b last:border-b-0">
                <td className="text-muted-foreground px-3 py-2 tabular-nums">{row.line}</td>
                <td className="text-foreground px-3 py-2">{row.label}</td>
                <td className="px-3 py-2">
                  <p className="text-foreground">{UNMATCHED_OUTCOME_LABELS[row.outcome]}</p>
                  {row.problems.length > 0 ? (
                    <p className="text-muted-foreground text-xs">{row.problems.join('; ')}</p>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
