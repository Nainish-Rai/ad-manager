import { requireActor } from '@/server/auth'
import { getStudio, type Studio } from '@/server/services/studio'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** The Studio's async state: empty without Brands, since a Brief always names one. */
export async function studioState(runId: string | undefined): Promise<AsyncState<Studio>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.studio[actor.reason] }
  const studio = await getStudio(actor.value, { runId })
  if (!studio.ok) {
    return studio.reason === 'forbidden_role'
      ? { status: 'denied', message: messages.studio.forbidden_role }
      : { status: 'error', message: messages.studio[studio.reason] }
  }
  return studio.value.brands.length === 0 ? { status: 'empty' } : { status: 'success', data: studio.value }
}
