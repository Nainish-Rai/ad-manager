import type { ReactNode } from 'react'

import type { EngineFinding } from '@/server/compliance'
import type { DestinationScan, PixelVendor, TrackingPixel } from '@/server/destination'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { messages, type UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'

/** What the Ad editor knows about Destination Findings: the Check may not have run on this scan yet. */
export type DestinationFindings =
  | { status: 'not_checked' }
  | {
      status: 'checked'
      items: readonly Pick<EngineFinding, 'ruleId' | 'displaySeverity' | 'layer' | 'message' | 'span'>[]
    }

/** Every state the Destination area of the Ad editor can be in (#8). */
export type DestinationResultState =
  | { status: 'not_provided' }
  | { status: 'fetching'; url: string }
  | { status: 'scanned'; scan: DestinationScan; findings: DestinationFindings }
  /** The URL was edited since this scan; the result shown belongs to the old URL. */
  | { status: 'stale'; scan: DestinationScan; findings: DestinationFindings }
  /** The scan itself could not run (a server failure, not a page problem). */
  | { status: 'error'; message: UserMessage; retry?: ReactNode }

export function DestinationResult({ state }: { state: DestinationResultState }) {
  switch (state.status) {
    case 'not_provided':
      return (
        <p className="text-muted-foreground text-sm">
          No Destination yet. Add the landing page URL so its text and tracking pixels are checked with the
          Ad.
        </p>
      )
    case 'fetching':
      return (
        <p className="text-muted-foreground flex items-center gap-2 text-sm" aria-busy>
          <Spinner aria-hidden /> Scanning {state.url}…
        </p>
      )
    case 'scanned':
      return <ScanCard scan={state.scan} findings={state.findings} />
    case 'stale':
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="info">
            The URL changed since this scan. Scan again to check the new Destination.
          </Notice>
          <ScanCard scan={state.scan} findings={state.findings} />
        </div>
      )
    case 'error':
      return (
        <div className="flex flex-col gap-3" role="alert">
          <Notice tone="destructive">
            <span className="font-medium">{state.message.title}</span> {state.message.action}
          </Notice>
          {state.retry}
        </div>
      )
  }
}

function ScanCard({ scan, findings }: { scan: DestinationScan; findings: DestinationFindings }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <ScanHeader scan={scan} />
      <ScanBody scan={scan} findings={findings} />
    </Card>
  )
}

function ScanHeader({ scan }: { scan: DestinationScan }) {
  const status = STATUS_BADGES[scan.status]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={status.variant}>{status.label}</Badge>
      <span className="text-foreground min-w-0 truncate text-sm">{scan.requestedUrl}</span>
    </div>
  )
}

const STATUS_BADGES: Record<
  DestinationScan['status'],
  { label: string; variant: 'success' | 'info' | 'warning' }
> = {
  fetched: { label: 'Reached', variant: 'success' },
  redirected: { label: 'Redirected', variant: 'info' },
  no_text: { label: 'No text', variant: 'warning' },
  unreachable: { label: 'Unreachable', variant: 'warning' },
  blocked: { label: 'Blocked', variant: 'warning' },
  timed_out: { label: 'Timed out', variant: 'warning' },
}

function ScanBody({ scan, findings }: { scan: DestinationScan; findings: DestinationFindings }) {
  switch (scan.status) {
    case 'fetched':
      return (
        <>
          {scan.truncated ? <TruncatedNotice /> : null}
          <Pixels pixels={scan.pixels} />
          <FindingsList findings={findings} emptyCopy="No Findings on the landing page." />
        </>
      )
    case 'redirected':
      return (
        <>
          <p className="text-muted-foreground text-sm">
            Final URL: <span className="text-foreground break-all">{scan.finalUrl}</span>
          </p>
          {scan.truncated ? <TruncatedNotice /> : null}
          <Pixels pixels={scan.pixels} />
          <FindingsList findings={findings} emptyCopy="No Findings on the landing page." />
        </>
      )
    case 'no_text':
      return (
        <>
          <GapNotice message={messages.destination[scan.reason]} />
          <Pixels pixels={scan.pixels} />
          <FindingsList
            findings={findings}
            emptyCopy="No tracking-pixel Findings. The page text was not checked."
          />
        </>
      )
    case 'unreachable':
      return <GapNotice message={messages.destination[scan.reason]} httpStatus={scan.httpStatus} />
    case 'blocked':
      return <GapNotice message={messages.destination[scan.reason]} httpStatus={scan.httpStatus} />
    case 'timed_out':
      return <GapNotice message={messages.destination.timed_out} />
  }
}

/** A Destination that could not be read is a coverage gap; it never reads as clean. */
function GapNotice({ message, httpStatus }: { message: UserMessage; httpStatus?: number }) {
  return (
    <Notice tone="warning">
      <span className="font-medium">Coverage gap: {message.title}</span> {message.action}
      {httpStatus === undefined ? null : <span className="text-muted-foreground"> (HTTP {httpStatus})</span>}
    </Notice>
  )
}

function TruncatedNotice() {
  return (
    <Notice tone="info">
      The page is very long; only its first part was checked. Review the rest yourself.
    </Notice>
  )
}

const PIXEL_LABELS: Record<PixelVendor, string> = {
  meta: 'Meta Pixel',
  tiktok: 'TikTok Pixel',
  google: 'Google tag',
}

function Pixels({ pixels }: { pixels: readonly TrackingPixel[] }) {
  if (pixels.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">No Meta, TikTok or Google pixels in the page source.</p>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Tracking pixels:</span>
      {pixels.map((pixel) => (
        <Badge key={pixel.vendor} variant="warning" title={pixel.evidence}>
          {PIXEL_LABELS[pixel.vendor]}
        </Badge>
      ))}
    </div>
  )
}

function FindingsList({ findings, emptyCopy }: { findings: DestinationFindings; emptyCopy: string }) {
  switch (findings.status) {
    case 'not_checked':
      return (
        <p className="text-muted-foreground text-sm">
          Not checked yet. Run a Check to see Destination Findings.
        </p>
      )
    case 'checked': {
      const items = findings.items.filter((finding) => finding.span.source === 'destination')
      if (items.length === 0) {
        return <p className="text-muted-foreground text-sm">{emptyCopy}</p>
      }
      return (
        <ul className="flex flex-col gap-2">
          {items.map((finding, index) => (
            <li key={`${finding.ruleId}-${index}`} className="flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={finding.displaySeverity === 'S4' ? 'secondary' : 'destructive'}>
                  {finding.displaySeverity}
                </Badge>
                <Badge variant="outline">Destination</Badge>
                <Badge variant="outline">{finding.layer === 'regulatory' ? 'Regulatory' : 'Platform'}</Badge>
              </div>
              <p className="text-foreground">{finding.message}</p>
              {finding.span.end > finding.span.start ? (
                <p className="text-muted-foreground">“{finding.span.text}”</p>
              ) : null}
            </li>
          ))}
        </ul>
      )
    }
  }
}
