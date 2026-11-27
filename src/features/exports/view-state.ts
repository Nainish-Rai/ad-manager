import { requireActor } from '@/server/auth'
import { getExportPanel, type ExportPanel } from '@/server/services/exports'

import type { AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'

/** The export panel's state for an Ad: denied with copy unless its current Ad Version is Approved. */
export async function exportPanelState(
  adId: string,
): Promise<AsyncState<Extract<ExportPanel, { status: 'ready' }>>> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'denied', message: messages.exports[actor.reason] }
  const panel = await getExportPanel(actor.value, adId)
  if (!panel.ok) return { status: 'error', message: messages.exports[panel.reason] }
  if (panel.value.status === 'not_approved')
    return { status: 'denied', message: messages.exports.not_approved }
  return panel.value.fields.length === 0 ? { status: 'empty' } : { status: 'success', data: panel.value }
}
