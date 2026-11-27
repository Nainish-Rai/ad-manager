'use server'

import { requireActor } from '@/server/auth'
import { dismissFinding, dismissFindingInput, type FindingsReason } from '@/server/services/findings'

import { messages, type UserMessage } from '../../shared/messages'

export type DismissActionResult = { ok: true } | { ok: false; reason: FindingsReason; message: UserMessage }

function failure(reason: FindingsReason): { ok: false; reason: FindingsReason; message: UserMessage } {
  return { ok: false, reason, message: messages.findings[reason] }
}

export async function dismissFindingAction(input: unknown): Promise<DismissActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = dismissFindingInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const dismissed = await dismissFinding(actor.value, parsed.data)
  return dismissed.ok ? { ok: true } : failure(dismissed.reason)
}
