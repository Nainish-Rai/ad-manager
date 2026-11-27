import Link from 'next/link'
import type { ReactNode } from 'react'

import { fieldLabel, type Channel } from '@/server/services/ads-fields'
import { MAX_FIX_LOOP_ROUNDS } from '@/server/generation/variants/limits'
import type { VariantView } from '@/server/services/studio'
import { Card } from '@/ui/card'
import { Skeleton } from '@/ui/skeleton'
import { TextShimmer } from '@/ui/text-shimmer'

import { CheckFindings, VerdictPerLayer } from '../findings'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'

type VariantCardProps = {
  variant: VariantView
  channel: Channel
  selected: boolean
  onToggle: () => void
}

export function VariantCard({ variant, channel, selected, onToggle }: VariantCardProps) {
  const title = `Variant ${variant.position + 1}`
  switch (variant.status) {
    case 'drafting':
      return (
        <Card className="flex flex-col gap-3 p-4" aria-busy>
          <CardTitle
            title={title}
            status={<TextShimmer className="text-muted-foreground text-sm">Drafting…</TextShimmer>}
          />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </Card>
      )
    case 'checking':
      return (
        <Card className="flex flex-col gap-3 p-4" aria-busy>
          <CardTitle
            title={title}
            status={
              <TextShimmer className="text-muted-foreground text-sm">
                {`Checking, round ${variant.round} of ${MAX_FIX_LOOP_ROUNDS}`}
              </TextShimmer>
            }
          />
          <VariantFields fields={variant.fields} channel={channel} />
        </Card>
      )
    case 'done':
    case 'done_with_findings':
      return (
        <Card className="flex flex-col gap-4 p-4">
          <CardTitle
            title={title}
            status={
              variant.saved.status === 'saved' ? (
                <Link href={`/ads/${variant.saved.adId}`} className="text-sm underline underline-offset-2">
                  Saved as an Ad
                </Link>
              ) : (
                <label className="text-foreground flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selected} onChange={onToggle} />
                  Select to save
                </label>
              )
            }
          />
          <VariantFields fields={variant.fields} channel={channel} />
          <VerdictPerLayer verdicts={variant.check.verdicts} overall={variant.check.overallVerdict} />
          <p className="text-muted-foreground text-xs">
            Checked in {variant.round} round{variant.round === 1 ? '' : 's'} of {MAX_FIX_LOOP_ROUNDS}, without
            image or Destination. The full Check runs when the saved Ad is submitted.
          </p>
          {variant.status === 'done_with_findings' ? (
            <Notice tone="warning">
              <span className="font-medium">{messages.studio.fix_loop_exhausted.title}</span>{' '}
              {messages.studio.fix_loop_exhausted.action}
            </Notice>
          ) : null}
          <details className="group">
            <summary className="text-foreground cursor-pointer text-sm">
              Findings ({variant.check.findings.length})
            </summary>
            <div className="mt-3">
              <CheckFindings
                findings={variant.check.findings}
                coverage={variant.check.coverage}
                completeness={variant.check.completeness}
                sourceFor={(finding) =>
                  finding.span.source === 'ad_field'
                    ? {
                        label: fieldLabel(channel, finding.span.field),
                        text: variant.fields[finding.span.field] ?? '',
                      }
                    : undefined
                }
              />
            </div>
          </details>
        </Card>
      )
    case 'failed':
      return (
        <Card className="flex flex-col gap-3 p-4">
          <CardTitle title={title} status={null} />
          <Notice tone="destructive">
            <span className="font-medium">{messages.studio[variant.reason].title}</span>{' '}
            {messages.studio[variant.reason].action}
          </Notice>
        </Card>
      )
  }
}

function CardTitle({ title, status }: { title: string; status: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-foreground font-medium">{title}</h3>
      {status}
    </div>
  )
}

function VariantFields({ fields, channel }: { fields: Record<string, string>; channel: Channel }) {
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
      {Object.entries(fields).map(([key, text]) => (
        <div key={key} className="contents">
          <dt className="text-muted-foreground">{fieldLabel(channel, key)}</dt>
          <dd className="text-foreground break-words">{text}</dd>
        </div>
      ))}
    </dl>
  )
}
