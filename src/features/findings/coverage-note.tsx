import type { CheckerCoverage } from '@/server/compliance'

import { messages } from '../shared/messages'

/**
 * Which checks ran, were skipped (and why) or failed. Shown with every Check result so "no Findings" is never
 * read as clean when checks did not run (#2, section 4).
 */
export function CoverageNote({ coverage }: { coverage: readonly CheckerCoverage[] }) {
  if (coverage.length === 0) {
    return (
      <p className="text-muted-foreground text-xs">No checks are registered yet, so nothing was checked.</p>
    )
  }
  const ran = coverage.filter((entry) => entry.status === 'ran').length
  const skipped = coverage.flatMap((entry) => (entry.status === 'skipped' ? [entry] : []))
  const failed = coverage.flatMap((entry) => (entry.status === 'failed' ? [entry] : []))
  // Several checkers can skip or fail for the same reason; say each reason once.
  const skipReasons = uniqueBy(skipped, (entry) => `${entry.reason}:${entry.missing?.join(',') ?? ''}`)
  const failReasons = uniqueBy(failed, (entry) => entry.reason)
  return (
    <div className="text-muted-foreground flex flex-col gap-0.5 text-xs">
      <p>
        {plural(ran, 'check')} ran
        {skipped.length > 0 ? ` · ${skipped.length} skipped` : ''}
        {failed.length > 0 ? ` · ${failed.length} failed` : ''}
      </p>
      {skipReasons.map((entry) => (
        <p key={entry.checkerId}>
          {messages.coverage[entry.reason].title}
          {entry.missing && entry.missing.length > 0 ? ` Missing: ${entry.missing.join(', ')}.` : ''}{' '}
          {messages.coverage[entry.reason].action}
        </p>
      ))}
      {failReasons.map((entry) => (
        <p key={entry.checkerId} className="text-destructive">
          {messages.coverage[entry.reason].title} {messages.coverage[entry.reason].action}
        </p>
      ))}
    </div>
  )
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const value = key(item)
    if (seen.has(value)) return false
    seen.add(value)
    return true
  })
}
