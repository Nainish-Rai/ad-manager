'use server'

import { requireActor } from '@/server/auth'
import {
  approveAdVersion,
  approveAdVersionInput,
  rejectAdVersion,
  rejectAdVersionInput,
  requestChanges,
  requestChangesInput,
  type ReviewsReason,
} from '@/server/services/reviews'

import { messages, type UserMessage } from '../shared/messages'

export type ReviewActionResult = { ok: true } | { ok: false; reason: ReviewsReason; message: UserMessage }

function failure(reason: ReviewsReason): { ok: false; reason: ReviewsReason; message: UserMessage } {
  return { ok: false, reason, message: messages.reviews[reason] }
}

/** Approve with a re-authenticated signature. A session that expired while signing returns `session_expired`. */
export async function approveAction(input: unknown): Promise<ReviewActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = approveAdVersionInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const approved = await approveAdVersion(actor.value, parsed.data)
  return approved.ok ? { ok: true } : failure(approved.reason)
}

export async function requestChangesAction(input: unknown): Promise<ReviewActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = requestChangesInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const requested = await requestChanges(actor.value, parsed.data)
  return requested.ok ? { ok: true } : failure(requested.reason)
}

export async function rejectAction(input: unknown): Promise<ReviewActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = rejectAdVersionInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const rejected = await rejectAdVersion(actor.value, parsed.data)
  return rejected.ok ? { ok: true } : failure(rejected.reason)
}
