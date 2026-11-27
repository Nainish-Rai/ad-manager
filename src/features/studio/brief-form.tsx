'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'

import { CHANNEL_LABELS, type Channel } from '@/server/services/ads-fields'
import type { StudioBrand } from '@/server/services/studio'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { generateVariantsAction, type BriefFormState } from './actions'

const CHANNELS: readonly Channel[] = ['meta', 'google_search']

/** The Brief: Brand, audience, angle and channel. Submitting starts a run of Variants. */
export function BriefForm({ brands }: { brands: readonly StudioBrand[] }) {
  const [state, formAction, pending] = useActionState<BriefFormState, FormData>(generateVariantsAction, {
    status: 'idle',
  })
  const [brandId, setBrandId] = useState(brands[0]?.id ?? '')
  // One key per form, so a double submit starts one run.
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const brand = brands.find((entry) => entry.id === brandId)
  return (
    <Card className="p-5">
      <form action={formAction} className="flex flex-col gap-4">
        <h2 className="text-foreground font-medium">Brief</h2>
        {state.status === 'error' ? (
          <Notice tone="destructive">
            <span className="font-medium">{state.message.title}</span> {state.message.action}
          </Notice>
        ) : null}
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="brief-brand" className="text-foreground text-sm">
            Brand
          </label>
          <select
            id="brief-brand"
            name="brandId"
            value={brandId}
            onChange={(event) => setBrandId(event.target.value)}
            className="border-input bg-background text-foreground h-9 rounded-lg border px-3 text-sm"
          >
            {brands.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
          {brand ? <BrandClaimsNote brand={brand} /> : null}
        </div>
        <Field
          id="brief-audience"
          name="audience"
          label="Audience"
          placeholder="Adults 35–60 considering weight care"
          required
          maxLength={300}
        />
        <Field
          id="brief-angle"
          name="angle"
          label="Angle"
          placeholder="Care from licensed clinicians, from home"
          required
          maxLength={300}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-foreground mb-1.5 text-sm">Channel</legend>
          {CHANNELS.map((channel, index) => (
            <label key={channel} className="text-foreground flex items-center gap-2 text-sm">
              <input type="radio" name="channel" value={channel} defaultChecked={index === 0} />
              {CHANNEL_LABELS[channel]}
            </label>
          ))}
        </fieldset>
        <Button type="submit" loading={pending} disabled={pending || !brand} className="self-start">
          Generate 5 Variants
        </Button>
      </form>
    </Card>
  )
}

/** Without Approved Claims the Variants can only use non-claim copy; say so before the Marketer generates. */
function BrandClaimsNote({ brand }: { brand: StudioBrand }) {
  if (brand.approvedClaimCount === 0) {
    return (
      <Notice tone="warning">
        <span className="font-medium">{messages.studio.no_approved_claims.title}</span> Variants will use only
        non-claim copy.{' '}
        <Link href={`/claims?brand=${brand.id}`} className="underline underline-offset-2">
          Add Approved Claims
        </Link>
      </Notice>
    )
  }
  return (
    <p className="text-muted-foreground text-xs">
      Health claims come only from this Brand&apos;s {brand.approvedClaimCount} Approved Claim
      {brand.approvedClaimCount === 1 ? '' : 's'}.
      {brand.profileIncomplete ? ' Its Product Profile is incomplete, so some checks will be skipped.' : ''}
    </p>
  )
}
