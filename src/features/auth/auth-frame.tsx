import type { ReactNode } from 'react'

import { Card } from '@/ui/card'

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <main className="bg-muted flex min-h-dvh items-center justify-center px-4">
      <Card className="flex w-full max-w-sm flex-col gap-5 p-6">
        <header className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs">Ad Manager</p>
          <h1 className="text-foreground text-lg font-medium">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </header>
        {children}
      </Card>
    </main>
  )
}
