import { AdminScreen } from '@/features/admin/admin-screen'
import { messages } from '@/features/shared/messages'
import { requireOperator } from '@/server/auth'
import { getRuleChangeAdmin } from '@/server/services/rules'

/** The global rule-change queue: our concierge operators only, not an Organization's Admin. */
export default async function Page() {
  const operator = await requireOperator()
  if (!operator.ok)
    return <AdminScreen state={{ status: 'denied', message: messages.common[operator.reason] }} />
  return <AdminScreen state={{ status: 'success', data: await getRuleChangeAdmin(operator.value) }} />
}
