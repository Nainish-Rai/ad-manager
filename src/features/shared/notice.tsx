import type { ReactNode } from 'react'

import { cn } from '@/ui/utils'

const TONES = {
  info: 'border-[color-mix(in_oklab,var(--info)_25%,var(--background))] bg-[color-mix(in_oklab,var(--info)_7%,var(--background))]',
  warning:
    'border-[color-mix(in_oklab,var(--warning)_25%,var(--background))] bg-[color-mix(in_oklab,var(--warning)_7%,var(--background))]',
  destructive:
    'border-[color-mix(in_oklab,var(--destructive)_25%,var(--background))] bg-[color-mix(in_oklab,var(--destructive)_7%,var(--background))]',
} as const

/** A one-line banner above content: stale data, coverage gaps, an expired session. */
export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <div role="status" className={cn('text-foreground rounded-lg border px-3 py-2 text-sm', TONES[tone])}>
      {children}
    </div>
  )
}
