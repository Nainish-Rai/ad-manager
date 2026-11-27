import * as React from 'react'

import { cn } from '@/ui/utils'

/** A bordered surface for grouping content. Tokens only. */
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn(
        'bg-card text-card-foreground rounded-xl border shadow-[0_1px_2px_0_rgb(0_0_0/0.04)]',
        className,
      )}
      {...props}
    />
  )
}

export { Card }
