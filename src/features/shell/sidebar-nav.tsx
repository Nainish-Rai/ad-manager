'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { Role } from '@/server/domain/roles'
import { cn } from '@/ui/utils'

import { navigation } from './navigation'

export function SidebarNav({ role, isOperator }: { role: Role; isOperator: boolean }) {
  const pathname = usePathname()
  const items = navigation.filter(
    (item) => (!item.roles || item.roles.includes(role)) && (!item.operatorOnly || isOperator),
  )
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((item) => {
        // An item with its own sub-items (/admin and /admin/labeling) is active only on its exact path.
        const hasSubItems = items.some((other) => other.href.startsWith(`${item.href}/`))
        const active = pathname === item.href || (!hasSubItems && pathname.startsWith(`${item.href}/`))
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'text-muted-foreground hover:bg-foreground/5 hover:text-foreground rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150',
              active && 'bg-foreground/7 text-foreground',
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
