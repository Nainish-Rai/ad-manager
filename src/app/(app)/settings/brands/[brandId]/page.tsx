import { BrandScreen } from '@/features/settings/brand-screen'
import { profileCheckLabels } from '@/features/settings/copy'
import type { AsyncState } from '@/features/shared/async-view'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getBrand, type BrandDetail } from '@/server/services/brands'

export default async function Page({ params }: { params: Promise<{ brandId: string }> }) {
  const { brandId } = await params
  const actor = await requireActor()
  if (!actor.ok) {
    return <BrandScreen title="Brand" state={{ status: 'denied', message: messages.brands[actor.reason] }} />
  }
  const brand = await getBrand(actor.value, { brandId })
  if (!brand.ok) {
    return <BrandScreen title="Brand" state={{ status: 'error', message: messages.brands[brand.reason] }} />
  }
  return <BrandScreen title={brand.value.name} state={stateFor(brand.value)} />
}

/** A Product Profile changed after a Check makes that Check stale; that outranks the skipped-checks note. */
function stateFor(brand: BrandDetail): AsyncState<BrandDetail> {
  const { staleness, skippedChecks } = brand.profile
  if (staleness.status === 'stale') {
    const ads = staleness.staleAdCount === 1 ? '1 Ad was' : `${staleness.staleAdCount} Ads were`
    return {
      status: 'stale',
      data: brand,
      reason: `the Product Profile changed after ${ads} last checked; re-check them`,
    }
  }
  if (skippedChecks.length > 0) {
    return {
      status: 'partial',
      data: brand,
      gaps: skippedChecks.map((check) => profileCheckLabels[check.checkerId]),
    }
  }
  return { status: 'success', data: brand }
}
