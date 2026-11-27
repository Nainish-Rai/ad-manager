import { ClaimsScreen } from '@/features/claims/claims-screen'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getClaimsLibrary } from '@/server/services/claims'

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ brand?: string | string[] }>
}) {
  const { brand } = await searchParams
  const actor = await requireActor()
  if (!actor.ok) return <ClaimsScreen state={{ status: 'denied', message: messages.claims[actor.reason] }} />
  const library = await getClaimsLibrary(actor.value, {
    brandId: typeof brand === 'string' ? brand : undefined,
  })
  if (!library.ok)
    return <ClaimsScreen state={{ status: 'error', message: messages.claims[library.reason] }} />
  switch (library.value.status) {
    case 'no_brands':
      return <ClaimsScreen state={{ status: 'empty' }} />
    case 'ready':
      return <ClaimsScreen state={{ status: 'success', data: library.value }} />
  }
}
