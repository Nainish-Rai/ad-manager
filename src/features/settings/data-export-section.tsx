'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type {
  DataExportDataset,
  DataExportFormat,
  DataExportReason,
  DataExportSummary,
} from '@/server/services/data-export'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { messages, type UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'

const DATASETS: readonly {
  dataset: DataExportDataset
  title: string
  detail: string
  one: string
  many: string
}[] = [
  {
    dataset: 'product_profiles',
    title: 'Product Profiles',
    detail: 'Every Brand and the facts in its Product Profile.',
    one: 'Brand',
    many: 'Brands',
  },
  {
    dataset: 'approved_claims',
    title: 'Approved Claims',
    detail: 'Every Approved Claim with its source document and page.',
    one: 'Approved Claim',
    many: 'Approved Claims',
  },
  {
    dataset: 'audit_trail',
    title: 'Audit trail',
    detail: 'Every audit entry for the Organization, oldest first.',
    one: 'entry',
    many: 'entries',
  },
]

const FORMAT_LABELS: Record<DataExportFormat, string> = { json: 'JSON', csv: 'CSV' }
/** CSV first: most Admins open the file in a spreadsheet. */
const FORMATS: readonly DataExportFormat[] = ['csv', 'json']

/** Admin-only download of the Organization's Product Profiles, Approved Claims and audit trail (#20). */
export function DataExportSection({ state }: { state: AsyncState<DataExportSummary> }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby="data-export-heading" data-testid="data-export">
      <div className="flex flex-col gap-1">
        <h2 id="data-export-heading" className="text-foreground text-base font-medium">
          Data export
        </h2>
        <p className="text-muted-foreground text-sm">
          Download a copy of the Organization&rsquo;s records. Each download is logged in the audit trail.
        </p>
      </div>
      <AsyncView state={state} empty={{ title: 'Nothing to export', detail: 'There is no data yet.' }}>
        {(summary) => (
          <Card className="divide-border divide-y">
            {DATASETS.map((entry) => (
              <DatasetRow key={entry.dataset} {...entry} rowCount={summary.counts[entry.dataset]} />
            ))}
          </Card>
        )}
      </AsyncView>
    </section>
  )
}

type DatasetRowProps = (typeof DATASETS)[number] & { rowCount: number }

type DownloadState =
  | { status: 'idle' }
  | { status: 'generating'; format: DataExportFormat }
  | { status: 'downloaded'; fileName: string }
  | { status: 'failed'; message: UserMessage }

function DatasetRow({ dataset, title, detail, one, many, rowCount }: DatasetRowProps) {
  const router = useRouter()
  const [state, setState] = useState<DownloadState>({ status: 'idle' })

  async function download(format: DataExportFormat) {
    setState({ status: 'generating', format })
    const next = await downloadFile(dataset, format)
    setState(next)
    // The export is now in the audit trail, so its count changed.
    if (next.status === 'downloaded') router.refresh()
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="flex flex-col gap-0.5">
          <span className="text-foreground font-medium">{title}</span>
          <span className="text-muted-foreground text-sm">{detail}</span>
          <span className="text-muted-foreground text-sm" data-testid={`${dataset}-count`}>
            {rowCount === 0
              ? `No ${many} yet. The file still downloads, with headers only.`
              : `${rowCount} ${rowCount === 1 ? one : many}`}
          </span>
        </span>
        <span className="flex gap-2">
          {FORMATS.map((format) => (
            <Button
              key={format}
              variant="outline"
              onClick={() => download(format)}
              loading={state.status === 'generating' && state.format === format}
              disabled={state.status === 'generating'}
              aria-label={`Download ${title} as ${FORMAT_LABELS[format]}`}
            >
              {FORMAT_LABELS[format]}
            </Button>
          ))}
        </span>
      </div>
      <DownloadStatus state={state} />
    </div>
  )
}

function DownloadStatus({ state }: { state: DownloadState }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'generating':
      return (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Generating the {FORMAT_LABELS[state.format]} file…
        </p>
      )
    case 'downloaded':
      return (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Downloaded {state.fileName}
        </p>
      )
    case 'failed':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      )
  }
}

async function downloadFile(dataset: DataExportDataset, format: DataExportFormat): Promise<DownloadState> {
  const query = new URLSearchParams({ dataset, format, idempotencyKey: crypto.randomUUID() })
  try {
    const response = await fetch(`/api/data-export?${query}`)
    if (!response.ok) return { status: 'failed', message: await failureMessage(response) }
    const fileName = fileNameOf(response) ?? `${dataset}.${format}`
    saveBlob(await response.blob(), fileName)
    return { status: 'downloaded', fileName }
  } catch {
    return { status: 'failed', message: messages.dataExport.export_failed }
  }
}

async function failureMessage(response: Response): Promise<UserMessage> {
  const body: unknown = await response.json().catch(() => undefined)
  const reason =
    typeof body === 'object' && body !== null && 'reason' in body && typeof body.reason === 'string'
      ? body.reason
      : undefined
  return reason && reason in messages.dataExport
    ? messages.dataExport[reason as DataExportReason]
    : messages.dataExport.export_failed
}

function fileNameOf(response: Response): string | undefined {
  return response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}
