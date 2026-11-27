import { requireActor } from '@/server/auth'
import { getFindingDismissals } from '@/server/services/findings'

import { dismissalSlots, NO_DISMISSAL_SLOTS, type DismissalSlots } from './dismissal-slots'

/**
 * The review screen's Dismissal slots for one Ad Version. The workspace read already renders signed-out,
 * wrong-role and not-found states, so a failed read here just offers nothing.
 */
export async function dismissalSlotsFor(adVersionId: string): Promise<DismissalSlots> {
  const actor = await requireActor()
  if (!actor.ok) return NO_DISMISSAL_SLOTS
  const dismissals = await getFindingDismissals(actor.value, adVersionId)
  return dismissals.ok ? dismissalSlots(dismissals.value, adVersionId) : NO_DISMISSAL_SLOTS
}
