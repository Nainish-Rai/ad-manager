import { requireActor } from '@/server/auth'
import type { Actor } from '@/server/domain/roles'
import { AD_STATES, type AdState } from '@/server/domain/states'
import { getAdList, type AdListItem } from '@/server/services/ads-queries'
import { getBrands } from '@/server/services/brands'
import { getOnboarding } from '@/server/services/onboarding'
import { getRadar, type RadarUpdateView } from '@/server/services/radar'
import { getReviewQueue } from '@/server/services/reviews-queries'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** Builds the Dashboard's async state from the existing queries, so the page stays a route only. */

/** The Dashboard lists this many recent Regulatory Updates; the Radar has the rest. */
export const UPDATES_ON_DASHBOARD = 5

/** A Blocked Ad's current Ad Version, which a Reviewer opens to dismiss a wrong S1 Finding (#15). */
export type BlockedAd = Pick<AdListItem, 'id' | 'adVersionId' | 'title' | 'brandName' | 'versionNumber'>

export type DashboardView = {
  adsByState: Record<AdState, number>
  totalAds: number
  /** Only Reviewers and Admins read the queue; a Marketer sees In review among the Ad states. */
  reviews:
    | { status: 'not_reviewer' }
    | { status: 'ready'; waiting: number; waitingOnYou: number; blocked: readonly BlockedAd[] }
  /** Read separately so a Radar failure leaves the Ad counts on screen. */
  updates: { status: 'ready'; recent: readonly RadarUpdateView[]; affecting: number } | { status: 'failed' }
  canWriteAds: boolean
  /** Sign-up's site scan already creates a Brand and an Ad, so an Admin still mid-onboarding is pointed back. */
  onboarding: { status: 'not_shown' } | { status: 'unfinished' }
}

/** Empty means a brand-new Organization: no Brand and no Ad yet, so onboarding comes first. */
export type DashboardState = { state: AsyncState<DashboardView>; canOnboard: boolean }

export async function dashboardState(): Promise<DashboardState> {
  const actor = await requireActor()
  if (!actor.ok)
    return { state: { status: 'denied', message: messages.ads[actor.reason] }, canOnboard: false }
  const canOnboard = actor.value.role === 'admin'
  const [list, brands] = await Promise.all([getAdList(actor.value), getBrands(actor.value)])
  if (!list.ok) return { state: { status: 'error', message: messages.ads[list.reason] }, canOnboard }
  if (!brands.ok) return { state: { status: 'error', message: messages.brands[brands.reason] }, canOnboard }
  if (list.value.length === 0 && brands.value.length === 0) return { state: { status: 'empty' }, canOnboard }
  const [reviews, updates, onboarding] = await Promise.all([
    getReviews(actor.value, list.value),
    getUpdates(actor.value),
    getOnboardingStatus(actor.value),
  ])
  if (reviews.status === 'failed') {
    return { state: { status: 'error', message: messages.reviews[reviews.reason] }, canOnboard }
  }
  return {
    state: {
      status: 'success',
      data: {
        adsByState: countByState(list.value.map((item) => item.state)),
        totalAds: list.value.length,
        reviews: reviews.view,
        updates,
        canWriteAds: actor.value.role === 'marketer' || actor.value.role === 'admin',
        onboarding,
      },
    },
    canOnboard,
  }
}

function countByState(states: readonly AdState[]): Record<AdState, number> {
  const counts = Object.fromEntries(AD_STATES.map((state) => [state, 0])) as Record<AdState, number>
  for (const state of states) counts[state] += 1
  return counts
}

async function getReviews(actor: Actor, ads: readonly AdListItem[]) {
  if (actor.role !== 'reviewer' && actor.role !== 'admin') {
    return { status: 'ok' as const, view: { status: 'not_reviewer' as const } }
  }
  const queue = await getReviewQueue(actor)
  if (!queue.ok) return { status: 'failed' as const, reason: queue.reason }
  return {
    status: 'ok' as const,
    view: {
      status: 'ready' as const,
      waiting: queue.value.length,
      waitingOnYou: queue.value.filter((item) => !item.authoredByYou).length,
      blocked: ads
        .filter((ad) => ad.state === 'blocked')
        .map(({ id, adVersionId, title, brandName, versionNumber }) => ({
          id,
          adVersionId,
          title,
          brandName,
          versionNumber,
        })),
    },
  }
}

/** The Radar's own "affects my Ads" read (#13), computed at read time over its newest updates. */
async function getUpdates(actor: Actor): Promise<DashboardView['updates']> {
  try {
    const radar = await getRadar(actor, { affects: 'mine' })
    return {
      status: 'ready',
      recent: radar.updates.slice(0, UPDATES_ON_DASHBOARD),
      affecting: radar.updates.length,
    }
  } catch (error) {
    console.error('Dashboard: reading the Radar failed', error)
    return { status: 'failed' }
  }
}

async function getOnboardingStatus(actor: Actor): Promise<DashboardView['onboarding']> {
  if (actor.role !== 'admin') return { status: 'not_shown' }
  const onboarding = await getOnboarding(actor)
  return onboarding.ok && !onboarding.value.finished ? { status: 'unfinished' } : { status: 'not_shown' }
}
