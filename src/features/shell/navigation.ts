import type { Role } from '@/server/domain/roles'

/** `operatorOnly` items are for our concierge team (OPERATOR_EMAILS), not any Organization role. */
export type NavItem = { href: string; label: string; roles?: readonly Role[]; operatorOnly?: true }

/** Sidebar navigation. Append-only: one line per screen. */
export const navigation: readonly NavItem[] = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/studio', label: 'Studio' },
  { href: '/ads', label: 'Ads' },
  { href: '/reviews', label: 'Reviews' },
  { href: '/radar', label: 'Radar' },
  { href: '/claims', label: 'Claims' },
  { href: '/performance', label: 'Performance' },
  { href: '/settings', label: 'Settings' },
  { href: '/onboarding', label: 'Onboarding' },
  { href: '/admin', label: 'Rule changes', operatorOnly: true },
  { href: '/fda-letters', label: 'FDA letters', operatorOnly: true },
  { href: '/admin/labeling', label: 'Eval labeling', operatorOnly: true },
  { href: '/inbox', label: 'Inbox' },
]
