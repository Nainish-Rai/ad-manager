import Link from 'next/link'

import type { AuditTrail, AuditTrailEntry } from '@/server/services/audit'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { auditActionLabel, DATE_TIME } from './labels'

/** Who did what and when to one Ad, oldest first. The log is append-only, so nothing here can be edited. */
export function AuditTrailScreen({ adId, state }: { adId: string; state: AsyncState<AuditTrail> }) {
  return (
    <Screen
      title="Audit trail"
      description="Every Ad Version, Check, Review and state change on this Ad, oldest first."
    >
      <Link href={`/ads/${adId}`} className="text-foreground self-start text-sm hover:underline">
        ← Back to the Ad
      </Link>
      <AsyncView
        state={state}
        empty={{ title: 'No audit entries yet', detail: 'Entries appear as soon as anyone changes this Ad.' }}
      >
        {(trail) => <AuditTable entries={groupQuickChecks(trail.entries)} />}
      </AsyncView>
    </Screen>
  )
}

type Row = { entry: AuditTrailEntry; repeated: number }

/** Quick Checks run while typing; consecutive runs by the same person on the same Ad Version fold into one row. */
function groupQuickChecks(entries: readonly AuditTrailEntry[]): Row[] {
  const rows: Row[] = []
  for (const entry of entries) {
    const last = rows[rows.length - 1]
    if (last && entry.action === 'quick_check_run' && sameRun(last.entry, entry)) {
      last.repeated += 1
      continue
    }
    rows.push({ entry, repeated: 1 })
  }
  return rows
}

function sameRun(a: AuditTrailEntry, b: AuditTrailEntry): boolean {
  return (
    a.action === b.action &&
    actorName(a) === actorName(b) &&
    JSON.stringify(a.adVersion) === JSON.stringify(b.adVersion)
  )
}

function actorName(entry: AuditTrailEntry): string {
  return entry.actor.kind === 'member' ? entry.actor.name : 'System'
}

function AuditTable({ entries }: { entries: readonly Row[] }) {
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground border-b text-xs">
          <tr>
            <th className="px-4 py-2 font-normal">When</th>
            <th className="px-4 py-2 font-normal">Who</th>
            <th className="px-4 py-2 font-normal">What</th>
            <th className="px-4 py-2 font-normal">Ad Version</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ entry, repeated }) => (
            <tr
              key={entry.id}
              className="border-b align-top last:border-b-0"
              data-audit-action={entry.action}
            >
              <td className="text-muted-foreground px-4 py-3 text-xs whitespace-nowrap">
                {DATE_TIME.format(entry.at)}
              </td>
              <td className="text-foreground px-4 py-3">{actorName(entry)}</td>
              <td className="px-4 py-3">
                <span className="text-foreground">
                  {auditActionLabel(entry.action)}
                  {repeated > 1 ? ` ×${repeated}` : ''}
                </span>
                <EntryDetail entry={entry} />
              </td>
              <td className="text-muted-foreground px-4 py-3 text-xs">
                {entry.adVersion.status === 'known' ? entry.adVersion.number : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

/** The few details worth reading in a row; the full record stays in the log. */
function EntryDetail({ entry }: { entry: AuditTrailEntry }) {
  const { details } = entry
  const parts = [
    text(details.toState) && `→ ${String(details.toState).replaceAll('_', ' ')}`,
    text(details.verdict) && `Verdict: ${String(details.verdict).replaceAll('_', ' ')}`,
    text(details.signatureMeaning) && `Signed “${String(details.signatureMeaning)}”`,
    text(details.comment) && `“${String(details.comment)}”`,
  ].filter(Boolean)
  if (parts.length === 0) return null
  return <p className="text-muted-foreground text-xs">{parts.join(' · ')}</p>
}

function text(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0
}
