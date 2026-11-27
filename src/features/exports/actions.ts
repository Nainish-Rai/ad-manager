'use server'

import { requireActor } from '@/server/auth'
import {
  exportAdVersion,
  exportAdVersionInput,
  recordFieldCopy,
  recordFieldCopyInput,
  type ExportsReason,
} from '@/server/services/exports'

import { messages, type UserMessage } from '../shared/messages'

type Failure = { ok: false; reason: ExportsReason; message: UserMessage }

export type ExportActionResult = { ok: true; exportId: string } | Failure

function failure(reason: ExportsReason): Failure {
  return { ok: false, reason, message: messages.exports[reason] }
}

/** Builds the ZIP; the panel then downloads it from `/api/exports/<exportId>`. */
export async function exportAdVersionAction(input: unknown): Promise<ExportActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = exportAdVersionInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const exported = await exportAdVersion(actor.value, parsed.data)
  return exported.ok ? { ok: true, exportId: exported.value.exportId } : failure(exported.reason)
}

export async function recordFieldCopyAction(input: unknown): Promise<ExportActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = recordFieldCopyInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const recorded = await recordFieldCopy(actor.value, parsed.data)
  return recorded.ok ? { ok: true, exportId: recorded.value.exportId } : failure(recorded.reason)
}
