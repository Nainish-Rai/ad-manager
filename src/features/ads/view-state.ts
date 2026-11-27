import { z } from 'zod'

import { requireActor } from '@/server/auth'
import type { Actor } from '@/server/domain/roles'
import { AD_STATES, type AdState } from '@/server/domain/states'
import { getAdList, getAdWorkspace, type AdListItem, type AdWorkspace } from '@/server/services/ads-queries'
import { getBrands, type BrandSummary } from '@/server/services/brands'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** Builds each Ads screen's async state from the queries, so pages stay routes only. */

function canWriteAds(actor: Actor): boolean {
  return actor.role === 'marketer' || actor.role === 'admin'
}

/** `?state=` on the Ads list, so each Dashboard count links into its filtered list. */
export const adListFilterInput = z.object({ state: z.enum(['all', ...AD_STATES]).catch('all') })
export type AdListFilter = { status: 'all' } | { status: 'state'; state: AdState }

export function parseAdListFilter(searchParams: Record<string, unknown>): AdListFilter {
  const { state } = adListFilterInput.parse(searchParams)
  return state === 'all' ? { status: 'all' } : { status: 'state', state }
}

export async function adListState(filter: AdListFilter = { status: 'all' }): Promise<{
  state: AsyncState<readonly AdListItem[]>
  canCreate: boolean
}> {
  const actor = await requireActor()
  if (!actor.ok) return { state: { status: 'denied', message: messages.ads[actor.reason] }, canCreate: false }
  const list = await getAdList(actor.value)
  const canCreate = canWriteAds(actor.value)
  if (!list.ok) return { state: { status: 'error', message: messages.ads[list.reason] }, canCreate }
  const items =
    filter.status === 'all' ? list.value : list.value.filter((item) => item.state === filter.state)
  return {
    state: items.length === 0 ? { status: 'empty' } : { status: 'success', data: items },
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

/**
 * For Reviewers on a Blocked or Non-compliant Ad: the review screen of its current Ad Version, where a wrong
 * Finding can be dismissed (#15). The review queue only lists Ads In review.
 */
export async function reviewFindingsHref(state: AsyncState<AdWorkspace>): Promise<string | undefined> {
  if (state.status !== 'success') return undefined
  const actor = await requireActor()
  if (!actor.ok || (actor.value.role !== 'reviewer' && actor.value.role !== 'admin')) return undefined
  const { ad, version } = state.data
  return ad.state === 'blocked' || ad.state === 'non_compliant' ? `/reviews/${version.id}` : undefined
}
