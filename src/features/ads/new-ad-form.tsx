'use client'

import { useActionState } from 'react'

import { CHANNEL_LABELS, type Channel } from '@/server/services/ads-fields'
import type { BrandSummary } from '@/server/services/brands'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { Notice } from '../shared/notice'
import { createAdAction, type CreateAdFormState } from './actions'

const CHANNELS: readonly Channel[] = ['meta', 'google_search']

export function NewAdForm({ brands }: { brands: readonly BrandSummary[] }) {
  const [state, formAction, pending] = useActionState<CreateAdFormState, FormData>(createAdAction, {
    status: 'idle',
  })
  return (
    <Card className="p-6">
      <form action={formAction} className="flex max-w-md flex-col gap-5">
        {state.status === 'error' ? (
          <Notice tone="destructive">
            <span className="font-medium">{state.message.title}</span> {state.message.action}
          </Notice>
        ) : null}
        <fieldset className="flex flex-col gap-2">
          <legend className="text-foreground mb-1.5 text-sm">Channel</legend>
          {CHANNELS.map((channel, index) => (
            <label key={channel} className="text-foreground flex items-center gap-2">
              <input type="radio" name="channel" value={channel} defaultChecked={index === 0} />
              {CHANNEL_LABELS[channel]}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="brandId" className="text-foreground text-sm">
            Brand
          </label>
          <select
            id="brandId"
            name="brandId"
            className="border-input bg-background text-foreground h-9 rounded-lg border px-3 text-sm"
          >
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
                {brand.profileStatus === 'incomplete' ? ' (Product Profile incomplete)' : ''}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground text-xs">
            Checks that need a missing Product Profile fact are skipped and shown as gaps.
          </p>
        </div>
        <Button type="submit" loading={pending} disabled={pending} className="self-start">
          Create Ad
        </Button>
      </form>
    </Card>
  )
}
