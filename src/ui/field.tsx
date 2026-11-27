import * as React from 'react'

import { cn } from '@/ui/utils'

/** A labelled text input. Tokens only, sized to match the kit's default button (36px). */
function Field({
  label,
  className,
  id,
  ...props
}: React.ComponentProps<'input'> & { label: string; id: string }) {
  return (
    <div data-slot="field" className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-foreground text-sm">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          'border-input bg-background text-foreground h-9 rounded-lg border px-3 text-sm outline-none',
          'placeholder:text-muted-foreground focus-visible:ring-ring/50 focus-visible:ring-3',
          className,
        )}
        {...props}
      />
    </div>
  )
}

export { Field }
