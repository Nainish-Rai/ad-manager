import type { ComponentProps } from 'react'

import { cn } from '@/ui/utils'

const CONTROL =
  'border-input bg-background text-foreground rounded-lg border px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-ring/50 focus-visible:ring-3'

type Labelled = { id: string; label: string; hint?: string }

/** A labelled select, matching the kit's `Field`. */
export function SelectField({
  id,
  label,
  hint,
  className,
  children,
  ...props
}: ComponentProps<'select'> & Labelled) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-foreground text-sm">
        {label}
      </label>
      <select id={id} className={cn(CONTROL, 'h-9', className)} {...props}>
        {children}
      </select>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  )
}

/** A labelled multi-line text input, matching the kit's `Field`. */
export function TextAreaField({
  id,
  label,
  hint,
  className,
  ...props
}: ComponentProps<'textarea'> & Labelled) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-foreground text-sm">
        {label}
      </label>
      <textarea id={id} rows={3} className={cn(CONTROL, 'py-2', className)} {...props} />
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  )
}
