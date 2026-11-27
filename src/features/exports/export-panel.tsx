'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import type { ExportField, ExportPanel as ExportPanelData } from '@/server/services/exports'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { messages, type UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'
import { exportAdVersionAction, recordFieldCopyAction } from './actions'

type ReadyPanel = Extract<ExportPanelData, { status: 'ready' }>

/** The ZIP's states (#16): a Needs re-review Ad asks for confirmation before generating. */
type ZipState =
  | { status: 'ready' }
  | { status: 'confirming' }
  | { status: 'generating' }
  | { status: 'downloaded' }
  | { status: 'failed'; message: UserMessage }

type CopyState =
  | { status: 'idle' }
  | { status: 'copied'; key: string }
  | { status: 'failed'; key: string; message: UserMessage }

const COPIED_CONFIRMATION_MS = 2000

/** Fixed locale and zone so the server render and hydration print the same text. */
const DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const DATE_TIME = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

const CLIPBOARD_BLOCKED: UserMessage = {
  title: 'The browser did not allow copying.',
  action: 'Select the text and copy it by hand.',
}

const BUNDLE_CONTENTS = {
  meta: 'the image creative, a Meta Ads Manager bulk-upload CSV and the approval certificate PDF',
  google_search: 'a Google Ads Editor import CSV and the approval certificate PDF',
} as const

/** Copy buttons per field and the ZIP download for an Approved Ad Version. Every export is logged. */
export function ExportPanel({ panel }: { panel: ReadyPanel }) {
  const router = useRouter()
  const [zip, setZip] = useState<ZipState>({ status: 'ready' })
  const [copy, setCopy] = useState<CopyState>({ status: 'idle' })
  const idempotencyKey = useRef(crypto.randomUUID())
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  async function copyField(field: ExportField) {
    clearTimeout(copiedTimer.current)
    // Copy first, while the click still counts as a user gesture; then log it.
    try {
      await navigator.clipboard.writeText(field.value)
    } catch {
      setCopy({ status: 'failed', key: field.key, message: CLIPBOARD_BLOCKED })
      return
    }
    const recorded = await recordFieldCopyAction({ adVersionId: panel.adVersionId, field: field.key })
    if (!recorded.ok) {
      setCopy({ status: 'failed', key: field.key, message: recorded.message })
      if (recorded.reason === 'not_approved') router.refresh()
      return
    }
    setCopy({ status: 'copied', key: field.key })
    copiedTimer.current = setTimeout(() => setCopy({ status: 'idle' }), COPIED_CONFIRMATION_MS)
  }

  async function downloadZip(confirmed: boolean) {
    if (panel.needsReReview && !confirmed) {
      setZip({ status: 'confirming' })
      return
    }
    setZip({ status: 'generating' })
    const exported = await exportAdVersionAction({
      adVersionId: panel.adVersionId,
      idempotencyKey: idempotencyKey.current,
      ...(panel.needsReReview ? { confirmReReview: 'needs_re_review' } : {}),
    })
    if (!exported.ok) {
      setZip({ status: 'failed', message: exported.message })
      if (exported.reason === 'not_approved') router.refresh()
      return
    }
    idempotencyKey.current = crypto.randomUUID()
    startDownload(`/api/exports/${exported.exportId}`)
    setZip({ status: 'downloaded' })
    router.refresh()
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <p className="text-muted-foreground text-sm">
        Ad Version {panel.versionNumber} · Approved by {panel.approvedBy.name} on{' '}
        {DATE.format(panel.approvedBy.signedAt)}
      </p>
      {panel.needsReReview ? (
        <Notice tone="warning">
          <span className="font-medium">This Ad needs re-review.</span> A Rule Pack changed after it was
          approved, so the approval may not hold under the current Rules. Exports are logged with this
          warning.
        </Notice>
      ) : null}

      <ul className="flex flex-col divide-y">
        {panel.fields.map((field) => (
          <FieldRow key={field.key} field={field} copy={copy} onCopy={() => copyField(field)} />
        ))}
      </ul>

      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">ZIP with {BUNDLE_CONTENTS[panel.channel]}.</p>
          {zip.status === 'confirming' ? null : (
            <Button
              size="sm"
              loading={zip.status === 'generating'}
              disabled={zip.status === 'generating'}
              onClick={() => downloadZip(false)}
            >
              {zip.status === 'generating' ? 'Generating ZIP…' : 'Download ZIP'}
            </Button>
          )}
        </div>
        <ZipStatus
          zip={zip}
          onConfirm={() => downloadZip(true)}
          onCancel={() => setZip({ status: 'ready' })}
        />
        <LastExport lastExport={panel.lastExport} />
        <p className="text-muted-foreground text-xs">
          {messages.exports.not_supported.title} {messages.exports.not_supported.action}
        </p>
      </div>
    </Card>
  )
}

function FieldRow({ field, copy, onCopy }: { field: ExportField; copy: CopyState; onCopy: () => void }) {
  const length = field.value.length
  const over = length > field.limit
  const mine = copy.status !== 'idle' && copy.key === field.key
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-foreground text-sm font-medium">{field.label}</span>
        <div className="flex items-center gap-3">
          <span
            className={
              over ? 'text-destructive text-xs tabular-nums' : 'text-muted-foreground text-xs tabular-nums'
            }
          >
            {length}/{field.limit}
          </span>
          <Button size="xs" variant="outline" onClick={onCopy} aria-label={`Copy ${field.label}`}>
            {mine && copy.status === 'copied' ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
      <p className="text-foreground text-sm break-words whitespace-pre-wrap">{field.value}</p>
      {over ? (
        <p className="text-destructive text-xs">
          Over the platform limit of {field.limit} characters; the platform may truncate or refuse it.
        </p>
      ) : null}
      {mine && copy.status === 'copied' ? (
        <p role="status" className="text-muted-foreground text-xs">
          Copied to the clipboard.
        </p>
      ) : null}
      {mine && copy.status === 'failed' ? (
        <Notice tone="destructive">
          <span className="font-medium">{copy.message.title}</span> {copy.message.action}
        </Notice>
      ) : null}
    </li>
  )
}

function ZipStatus({
  zip,
  onConfirm,
  onCancel,
}: {
  zip: ZipState
  onConfirm: () => void
  onCancel: () => void
}) {
  switch (zip.status) {
    case 'ready':
    case 'generating':
      return null
    case 'confirming':
      return (
        <div
          className="flex flex-col gap-3"
          role="alertdialog"
          aria-label="Export an Ad that needs re-review"
        >
          <Notice tone="warning">
            <span className="font-medium">Export an Ad that needs re-review?</span> The certificate will say a
            Rule Pack changed after this approval. Ask the Reviewer to re-review it first if you can.
          </Notice>
          <div className="flex gap-2">
            <Button size="sm" onClick={onConfirm}>
              Export anyway
            </Button>
            <Button size="sm" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </div>
      )
    case 'downloaded':
      return <Notice tone="info">ZIP generated. Your browser is downloading it.</Notice>
    case 'failed':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{zip.message.title}</span> {zip.message.action}
        </Notice>
      )
  }
}

function LastExport({ lastExport }: { lastExport: ReadyPanel['lastExport'] }) {
  switch (lastExport.status) {
    case 'none':
      return <p className="text-muted-foreground text-xs">Not exported yet.</p>
    case 'exported':
      return (
        <p className="text-muted-foreground text-xs">
          Last ZIP {lastExport.state === 'downloaded' ? 'downloaded' : 'generated'} by {lastExport.byName} on{' '}
          {DATE_TIME.format(lastExport.at)} UTC.
        </p>
      )
  }
}

/** A file download, not a navigation: the route answers with `Content-Disposition: attachment`. */
function startDownload(href: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  link.click()
}
