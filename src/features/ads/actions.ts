'use server'

import { redirect } from 'next/navigation'

import type { CheckResult } from '@/server/compliance'
import { requireActor } from '@/server/auth'
import {
  createAd,
  createAdInput,
  editAd,
  editAdInput,
  retryFullCheck,
  retryFullCheckInput,
  runQuickCheck,
  runQuickCheckInput,
  submitAdVersion,
  submitAdVersionInput,
  type AdsReason,
} from '@/server/services/ads'
import { enqueueFullCheck } from '@/server/workflows/check'

import { messages, type UserMessage } from '../shared/messages'

export type ActionResult = { ok: true } | { ok: false; reason: AdsReason; message: UserMessage }

export type CreateAdFormState = { status: 'idle' } | { status: 'error'; message: UserMessage }

function failure(reason: AdsReason): { ok: false; reason: AdsReason; message: UserMessage } {
  return { ok: false, reason, message: messages.ads[reason] }
}

export async function createAdAction(
  previous: CreateAdFormState,
  formData: FormData,
): Promise<CreateAdFormState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.ads[actor.reason] }
  const parsed = createAdInput.safeParse({
    channel: formData.get('channel'),
    brandId: formData.get('brandId'),
    fields: {},
  })
  if (!parsed.success) return { status: 'error', message: messages.ads.invalid_input }
  const created = await createAd(actor.value, parsed.data)
  if (!created.ok) return { status: 'error', message: messages.ads[created.reason] }
  redirect(`/ads/${created.value.adId}`)
}

export async function saveAdAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = editAdInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const saved = await editAd(actor.value, parsed.data)
  return saved.ok ? { ok: true } : failure(saved.reason)
}

export type QuickCheckActionResult = { ok: true; result: CheckResult } | { ok: false; message: UserMessage }

export async function quickCheckAction(input: unknown): Promise<QuickCheckActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = runQuickCheckInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const checked = await runQuickCheck(actor.value, parsed.data)
  return checked.ok ? { ok: true, result: checked.value.result } : failure(checked.reason)
}

/** Submit: a Draft starts the full Check in the background; a checked Ad goes to In review. */
export async function submitAdAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = submitAdVersionInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const submitted = await submitAdVersion(actor.value, parsed.data)
  if (!submitted.ok) return failure(submitted.reason)
  const { outcome } = submitted.value
  switch (outcome.status) {
    case 'check_queued':
      enqueueFullCheck({ adId: parsed.data.adId, check: outcome.check, submittedBy: actor.value })
      return { ok: true }
    case 'in_review':
      return { ok: true }
  }
}

export async function retryCheckAction(input: unknown): Promise<ActionResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = retryFullCheckInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const retried = await retryFullCheck(actor.value, parsed.data)
  if (!retried.ok) return failure(retried.reason)
  enqueueFullCheck({ adId: parsed.data.adId, check: retried.value.check, submittedBy: actor.value })
  return { ok: true }
}
