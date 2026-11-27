'use client'

import { useState } from 'react'

import {
  CHANNEL_FIELDS,
  type AdFields,
  type Channel,
  type FieldGroup,
  type FieldSpec,
} from '@/server/services/ads-fields'
import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

type CopyFieldsProps = {
  channel: Channel
  fields: AdFields
  readOnly: boolean
  onChange: (key: string, value: string) => void
}

/** The channel's copy fields with a character counter on each (#1 stories 22-23). */
export function CopyFields({ channel, fields, readOnly, onChange }: CopyFieldsProps) {
  return (
    <div className="flex flex-col gap-5">
      {CHANNEL_FIELDS[channel].map((group) => (
        <FieldGroupInputs
          key={group.key}
          group={group}
          fields={fields}
          readOnly={readOnly}
          onChange={onChange}
        />
      ))}
    </div>
  )
}

function FieldGroupInputs({
  group,
  fields,
  readOnly,
  onChange,
}: Omit<CopyFieldsProps, 'channel'> & { group: FieldGroup }) {
  const lastFilled = group.fields.findLastIndex((spec) => (fields[spec.key] ?? '').length > 0)
  const [shown, setShown] = useState(Math.max(group.initiallyShown, lastFilled + 1))
  const repeated = group.fields.length > 1
  const singular = group.label.replace(/s$/, '').toLowerCase()
  return (
    <fieldset className="flex flex-col gap-3">
      {repeated ? (
        <legend className="text-foreground mb-2 text-sm font-medium">
          {group.label}{' '}
          <span className="text-muted-foreground font-normal">
            (at least {group.required}, up to {group.fields.length})
          </span>
        </legend>
      ) : null}
      {group.fields.slice(0, shown).map((spec, index) => (
        <CountedInput
          key={spec.key}
          spec={spec}
          required={index < group.required}
          value={fields[spec.key] ?? ''}
          readOnly={readOnly}
          onChange={(value) => onChange(spec.key, value)}
        />
      ))}
      {repeated && !readOnly && shown < group.fields.length ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setShown(shown + 1)}
        >
          Add {singular}
        </Button>
      ) : null}
    </fieldset>
  )
}

function CountedInput({
  spec,
  required,
  value,
  readOnly,
  onChange,
}: {
  spec: FieldSpec
  required: boolean
  value: string
  readOnly: boolean
  onChange: (value: string) => void
}) {
  const over = value.length - spec.limit
  const counterId = `${spec.key}-counter`
  const className = cn(
    'border-input bg-background text-foreground w-full rounded-lg border px-3 text-sm outline-none',
    'placeholder:text-muted-foreground focus-visible:ring-ring/50 focus-visible:ring-3 read-only:bg-muted',
    over > 0 && 'border-destructive',
  )
  const shared = {
    id: spec.key,
    name: spec.key,
    value,
    readOnly,
    'aria-invalid': over > 0 || undefined,
    'aria-describedby': counterId,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={spec.key} className="text-foreground text-sm">
          {spec.label}
          {required ? null : <span className="text-muted-foreground"> (optional)</span>}
        </label>
        <span
          id={counterId}
          className={cn(
            'font-mono text-xs tabular-nums',
            over > 0 ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {value.length}/{spec.limit}
          {over > 0 ? ` · ${over} over` : ''}
        </span>
      </div>
      {spec.multiline ? (
        <textarea {...shared} rows={3} className={cn(className, 'py-2')} />
      ) : (
        <input {...shared} className={cn(className, 'h-9')} />
      )}
    </div>
  )
}
