import * as React from 'react'

import { cn } from '@/ui/utils'

/*
 * Measured on the original: bg-muted, 8px radius (rounded-md), overflow hidden. A full-width band, transparent ->
 * foreground at ~6% -> transparent, sweeps from translateX(-100%) to translateX(100%) every 1600ms, linear,
 * forever (it darkens in light mode and lightens in dark). Under prefers-reduced-motion the band is gone and the
 * placeholder is flat.
 */
const KEYFRAMES = `@keyframes skeleton-shimmer { from { transform: translateX(-100%) } to { transform: translateX(100%) } }`

/** A placeholder shown while content loads. Size it like what is coming; round it with `rounded-full` for avatars. */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <>
      <style href="agents-ui-skeleton" precedence="default">
        {KEYFRAMES}
      </style>
      <div
        data-slot="skeleton"
        aria-hidden
        className={cn(
          'bg-muted relative overflow-hidden rounded-md',
          'after:via-foreground/6 dark:after:via-foreground/7 after:absolute after:inset-0 after:bg-linear-to-r after:from-transparent after:to-transparent',
          'after:animate-[skeleton-shimmer_1600ms_linear_infinite] motion-reduce:after:hidden',
          className,
        )}
        {...props}
      />
    </>
  )
}

export { Skeleton }
