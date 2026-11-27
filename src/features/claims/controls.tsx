import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/ui/utils'

/** Matches the kit's Field input so text areas, selects and file inputs sit together in one form. */
const CONTROL =
  'border-input bg-background text-foreground rounded-lg border px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-ring/50 focus-visible:ring-3'

type Labelled = { label: string; id: string; hint?: ReactNode }

export function TextAreaField({
  label,
  id,
  hint,
  className,
  ...props
}: ComponentProps<'textarea'> & Labelled) {
  return (
    <LabelledControl label={label} id={id} hint={hint}>
      <textarea id={id} className={cn(CONTROL, 'min-h-20 py-2', className)} {...props} />
    </LabelledControl>
  )
}

export function SelectField({ label, id, hint, className, ...props }: ComponentProps<'select'> & Labelled) {
  return (
    <LabelledControl label={label} id={id} hint={hint}>
      <select id={id} className={cn(CONTROL, 'h-9', className)} {...props} />
    </LabelledControl>
  )
}

export function FileField({ label, id, hint, className, ...props }: ComponentProps<'input'> & Labelled) {
  return (
    <LabelledControl label={label} id={id} hint={hint}>
      <input
        id={id}
        type="file"
        className={cn(
          CONTROL,
          'h-9 py-1.5 file:mr-3 file:border-0 file:bg-transparent file:text-sm',
          className,
        )}
        {...props}
      />
    </LabelledControl>
  )
}

function LabelledControl({ label, id, hint, children }: Labelled & { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-foreground text-sm">
        {label}
      </label>
      {children}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  )
}
