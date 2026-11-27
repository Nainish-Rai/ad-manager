'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { fieldLabel, type AdFields, type Channel } from '@/server/services/ads-fields'
import type { AdWorkspace, FindingView, FullCheckView } from '@/server/services/ads-queries'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { CheckFindings, VerdictPerLayer } from '../findings'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { FindingPrecedents } from './finding-precedents'
import { RewriteSuggestions } from './rewrites/rewrite-suggestions'

/** While a full Check is queued or running, re-read the page this often so the result appears on its own. */
export const FULL_CHECK_POLL_MS = 2000

type FullCheckPanelProps = {
  workspace: AdWorkspace
  /** The editor's current copy, so Rewrites (#12) can tell when they are stale. */
  fields: AdFields
  justifications: Readonly<Record<string, string>>
  onJustify: (findingId: string, text: string) => void
  onRetry: () => void
  retrying: boolean
}

/** The full Check of the current Ad Version: its status, Verdict per Layer, coverage and Findings. */
export function FullCheckPanel(props: FullCheckPanelProps) {
  const { workspace } = props
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-foreground font-medium">Full Check</h2>
      {workspace.ad.state === 'check_incomplete' ? (
        <Notice tone="warning">
          <span className="font-medium">{messages.lifecycle.check_incomplete.title}</span>{' '}
          {messages.lifecycle.check_incomplete.action}
        </Notice>
      ) : null}
      <FullCheckBody {...props} check={workspace.fullCheck} />
      {workspace.canRetryCheck ? (
        <Button
          variant="outline"
          className="self-start"
          loading={props.retrying}
          disabled={props.retrying}
          onClick={props.onRetry}
        >
          Run the full Check again
        </Button>
      ) : null}
    </section>
  )
}

function FullCheckBody({
  check,
  workspace,
  fields,
  justifications,
  onJustify,
}: FullCheckPanelProps & { check: FullCheckView }) {
  switch (check.status) {
    case 'not_checked':
      return (
        <Card className="text-muted-foreground px-4 py-3">
          Not checked yet. Submit runs the full Check on this Ad Version.
        </Card>
      )
    case 'outdated':
      return (
        <Notice tone="info">
          The last full Check ran on Ad Version {check.checkedVersionNumber}. This Ad Version has not been
          checked; submit to check it.
        </Notice>
      )
    case 'queued':
    case 'running':
      return <CheckInProgress status={check.status} stalled={check.stalled} />
    case 'failed':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{messages.ads.check_failed.title}</span> Submit again to retry.
        </Notice>
      )
    case 'completed':
      return (
        <Card className="flex flex-col gap-4 p-4">
          <VerdictPerLayer verdicts={check.verdicts} overall={check.overallVerdict} />
          <CheckFindings
            findings={check.findings}
            coverage={check.coverage}
            completeness={check.completeness}
            sourceFor={(finding) => sourceFor(finding, workspace.ad.channel, workspace.version.fields)}
            renderBody={(finding) => (
              <>
                <JustificationSlot
                  finding={finding}
                  needed={needsJustification(workspace, finding.id)}
                  value={justifications[finding.id] ?? ''}
                  onChange={(text) => onJustify(finding.id, text)}
                />
                <RewriteSuggestions
                  finding={finding}
                  adVersion={workspace.version}
                  fields={fields}
                  editable={workspace.actions.includes('edit')}
                />
              </>
            )}
            renderFooter={(finding) => <FindingPrecedents ruleId={finding.ruleId} />}
          />
        </Card>
      )
  }
}

function CheckInProgress({ status, stalled }: { status: 'queued' | 'running'; stalled: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (stalled) return
    const interval = setInterval(() => router.refresh(), FULL_CHECK_POLL_MS)
    return () => clearInterval(interval)
  }, [router, stalled])
  if (stalled) {
    return (
      <Notice tone="warning">
        This Check is taking much longer than expected and may have been interrupted. Run it again.
      </Notice>
    )
  }
  return (
    <Card className="flex items-start gap-3 px-4 py-3" aria-live="polite">
      <Spinner aria-hidden className="mt-0.5" />
      <div>
        <p className="text-foreground">
          {status === 'queued' ? 'Full Check queued…' : 'Full Check running…'}
        </p>
        <p className="text-muted-foreground text-xs">
          You can leave this page. The Check keeps going and the result will be here when you come back.
        </p>
      </div>
    </Card>
  )
}

function needsJustification(workspace: AdWorkspace, findingId: string): boolean {
  return (
    workspace.submit.status === 'sends_to_review' &&
    workspace.submit.findingsNeedingJustification.includes(findingId)
  )
}

function sourceFor(finding: FindingView, channel: Channel, fields: AdFields) {
  if (finding.span.source !== 'ad_field') return undefined
  return { label: fieldLabel(channel, finding.span.field), text: fields[finding.span.field] ?? '' }
}

function JustificationSlot({
  finding,
  needed,
  value,
  onChange,
}: {
  finding: FindingView
  needed: boolean
  value: string
  onChange: (text: string) => void
}) {
  if (finding.justification.status === 'given') {
    return (
      <p className="text-foreground bg-muted rounded-lg px-3 py-2 text-sm">
        <span className="text-muted-foreground">Justification: </span>
        {finding.justification.text}
      </p>
    )
  }
  if (!needed) return null
  const id = `justification-${finding.id}`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-foreground text-sm">
        Justification
      </label>
      <textarea
        id={id}
        rows={2}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Why this Finding doesn't apply to this Ad"
        className="border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3"
      />
    </div>
  )
}
