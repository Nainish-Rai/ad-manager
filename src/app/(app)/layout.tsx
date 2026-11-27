import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { NoOrganizationScreen } from '@/features/auth/no-organization-screen'
import { AppShell } from '@/features/shell/app-shell'
import { isOperatorEmail, requireActor } from '@/server/auth'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor()
  if (actor.ok) {
    return (
      <AppShell actor={actor.value} isOperator={isOperatorEmail(actor.value.email)}>
        {children}
      </AppShell>
    )
  }
  switch (actor.reason) {
    case 'unauthenticated':
      redirect('/sign-in')
    case 'session_expired':
      redirect('/sign-in?reason=session_expired')
    case 'no_organization':
      return <NoOrganizationScreen />
    case 'forbidden_role':
    case 'not_operator':
      redirect('/dashboard')
  }
}
