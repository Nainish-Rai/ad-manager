import type { ReactNode } from 'react'

import type { Actor, Role } from '@/server/domain/roles'
import { Button } from '@/ui/button'

import { signOutAction } from '../auth/actions'
import { SidebarNav } from './sidebar-nav'

const ROLE_LABELS: Record<Role, string> = { marketer: 'Marketer', reviewer: 'Reviewer', admin: 'Admin' }

export function AppShell({
  actor,
  isOperator,
  children,
}: {
  actor: Actor
  isOperator: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-h-dvh">
      <aside className="bg-sidebar flex w-56 shrink-0 flex-col gap-6 border-r px-3 py-4">
        <div className="px-2.5">
          <p className="text-foreground font-medium">Ad Manager</p>
          <p className="text-muted-foreground truncate text-xs">{actor.organizationName}</p>
        </div>
        <SidebarNav role={actor.role} isOperator={isOperator} />
        <div className="mt-auto flex flex-col gap-2 px-2.5">
          <div>
            <p className="text-foreground truncate text-sm">{actor.name}</p>
            <p className="text-muted-foreground text-xs">{ROLE_LABELS[actor.role]}</p>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm" className="w-full">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  )
}
