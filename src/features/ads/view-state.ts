import { requireActor } from '@/server/auth'
import type { Actor } from '@/server/domain/roles'
import { getAdList, getAdWorkspace, type AdListItem, type AdWorkspace } from '@/server/services/ads-queries'
import { getBrands, type BrandSummary } from '@/server/services/brands'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** Builds each Ads screen's async state from the queries, so pages stay routes only. */

function canWriteAds(actor: Actor): boolean {
  return actor.role === 'marketer' || actor.role === 'admin'
}

export async function adListState(): Promise<{
  state: AsyncState<readonly AdListItem[]>
  canCreate: boolean
}> {
  const actor = await requireActor()
  if (!actor.ok) return { state: { status: 'denied', message: messages.ads[actor.reason] }, canCreate: false }
  const list = await getAdList(actor.value)
  const canCreate = canWriteAds(actor.value)
  if (!list.ok) return { state: { status: 'error', message: messages.ads[list.reason] }, canCreate }
  return {
    state: list.value.length === 0 ? { status: 'empty' } : { status: 'success', data: list.value },
    canCreate,
  }
}

/** Empty when the Organization has no Brand yet: an Ad always belongs to one. */
export async function newAdState(): Promise<AsyncState<{ brands: readonly BrandSummary[] }>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.ads[actor.reason] }
  if (!canWriteAds(actor.value)) return { status: 'denied', message: messages.ads.forbidden_role }
  const brands = await getBrands(actor.value)
  if (!brands.ok) return { status: 'error', message: messages.brands[brands.reason] }
  return brands.value.length === 0
    ? { status: 'empty' }
    : { status: 'success', data: { brands: brands.value } }
}

export async function adWorkspaceState(adId: string): Promise<AsyncState<AdWorkspace>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.ads[actor.reason] }
  const workspace = await getAdWorkspace(actor.value, adId)
  if (!workspace.ok) return { status: 'error', message: messages.ads[workspace.reason] }
  return { status: 'success', data: workspace.value }
}
