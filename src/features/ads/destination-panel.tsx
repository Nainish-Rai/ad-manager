'use client'

import { useEffect, useState } from 'react'

import type { AdWorkspace } from '@/server/services/ads-queries'
import type { LatestDestinationScan } from '@/server/services/destination-scans'
import { Button } from '@/ui/button'
import { Skeleton } from '@/ui/skeleton'

import { DestinationResult, type DestinationFindings, type DestinationResultState } from '../destination'
import type { UserMessage } from '../shared/messages'
import { latestDestinationScanAction } from './editor-actions'

type ScanState =
  | { status: 'loading' }
  | { status: 'loaded'; latest: LatestDestinationScan }
  | { status: 'error'; message: UserMessage }

/**
 * The Destination result (#8) under the Destination URL field: the scan the latest full Check ran with, and
 * that Check's Destination Findings. Reloads when the full Check settles.
 */
export function DestinationPanel({
  workspace,
  destinationUrl,
}: {
  workspace: AdWorkspace
  destinationUrl: string
}) {
  const { fullCheck } = workspace
  const checkKey = 'checkId' in fullCheck ? `${fullCheck.status}:${fullCheck.checkId}` : fullCheck.status
  const [scan, setScan] = useState<ScanState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void latestDestinationScanAction({ adId: workspace.ad.id })
      .catch(() => ({ ok: false as const, message: COULD_NOT_LOAD }))
      .then((answer) => {
        if (!current) return
        setScan(
          answer.ok
            ? { status: 'loaded', latest: answer.latest }
            : { status: 'error', message: answer.message },
        )
      })
    return () => {
      current = false
    }
  }, [workspace.ad.id, checkKey, attempt])
  if (scan.status === 'loading') return <Skeleton className="h-20 w-full" />
  const state = resultState(scan, workspace, destinationUrl.trim(), () => setAttempt((n) => n + 1))
  if (state === 'not_scanned') {
    return (
      <p className="text-muted-foreground text-sm">
        Not scanned yet. Submit runs the full Check, which scans this Destination with the Ad.
      </p>
    )
  }
  return (
    <div data-destination-result>
      <DestinationResult state={state} />
    </div>
  )
}

function resultState(
  scan: Exclude<ScanState, { status: 'loading' }>,
  workspace: AdWorkspace,
  url: string,
  retry: () => void,
): DestinationResultState | 'not_scanned' {
  if (scan.status === 'error') {
    return {
      status: 'error',
      message: scan.message,
      retry: (
        <Button variant="outline" size="sm" className="self-start" onClick={retry}>
          Try again
        </Button>
      ),
    }
  }
  const { fullCheck } = workspace
  if (!url) return { status: 'not_provided' }
  if (fullCheck.status === 'queued' || fullCheck.status === 'running') return { status: 'fetching', url }
  if (scan.latest.status === 'not_scanned') return 'not_scanned'
  const findings = destinationFindings(workspace, scan.latest.adVersionId)
  return url !== scan.latest.scan.requestedUrl
    ? { status: 'stale', scan: scan.latest.scan, findings }
    : { status: 'scanned', scan: scan.latest.scan, findings }
}

/** Findings belong to the full Check of the current Ad Version; a scan of an older version has none to show. */
function destinationFindings(workspace: AdWorkspace, scannedVersionId: string): DestinationFindings {
  const { fullCheck } = workspace
  if (fullCheck.status !== 'completed' || scannedVersionId !== workspace.version.id)
    return { status: 'not_checked' }
  return { status: 'checked', items: fullCheck.findings }
}

const COULD_NOT_LOAD: UserMessage = { title: 'The server did not answer.', action: 'Try again.' }
