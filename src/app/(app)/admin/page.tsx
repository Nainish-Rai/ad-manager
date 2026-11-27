import { AdminScreen } from '@/features/admin/admin-screen'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'

export default async function Page() {
  const actor = await requireActor('admin')
  if (!actor.ok) return <AdminScreen state={{ status: 'denied', message: messages.common[actor.reason] }} />
  return <AdminScreen />
}
