import { SettingsScreen } from '@/features/settings/settings-screen'
import type { AsyncState } from '@/features/shared/async-view'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getBrands, type BrandSummary } from '@/server/services/brands'

export default async function Page() {
  const actor = await requireActor()
  if (!actor.ok) {
    return (
      <SettingsScreen canEdit={false} state={{ status: 'denied', message: messages.brands[actor.reason] }} />
    )
  }
  const brands = await getBrands(actor.value)
  return <SettingsScreen canEdit={actor.value.role === 'admin'} state={stateFor(brands)} />
}

function stateFor(brands: Awaited<ReturnType<typeof getBrands>>): AsyncState<BrandSummary[]> {
  if (!brands.ok) return { status: 'error', message: messages.brands[brands.reason] }
  return brands.value.length === 0 ? { status: 'empty' } : { status: 'success', data: brands.value }
}
