'use server'

import { redirect } from 'next/navigation'

import { requireActor } from '@/server/auth'
import {
  createBrief,
  createBriefInput,
  generateVariants,
  saveVariantsAsAds,
  saveVariantsAsAdsInput,
  type StudioReason,
} from '@/server/services/studio'
import { enqueueVariantGeneration } from '@/server/workflows/generate'

import { messages, type UserMessage } from '../shared/messages'

export type BriefFormState = { status: 'idle' } | { status: 'error'; message: UserMessage }

function errorState(reason: StudioReason): BriefFormState {
  return { status: 'error', message: messages.studio[reason] }
}

/** Saves the Brief, starts a run of Variants in the background and shows it. */
export async function generateVariantsAction(
  previous: BriefFormState,
  formData: FormData,
): Promise<BriefFormState> {
  const actor = await requireActor()
  if (!actor.ok) return errorState(actor.reason)
  const parsed = createBriefInput.safeParse({
    brandId: formData.get('brandId'),
    audience: formData.get('audience'),
    angle: formData.get('angle'),
    channel: formData.get('channel'),
  })
  if (!parsed.success) return errorState('invalid_input')
  const brief = await createBrief(actor.value, parsed.data)
  if (!brief.ok) return errorState(brief.reason)
  return startRun(brief.value.briefId, String(formData.get('idempotencyKey') ?? crypto.randomUUID()))
}

/** A new run for an earlier Brief: after a failure, an interrupted run, or to get different Variants. */
export async function generateAgainAction(
  previous: BriefFormState,
  formData: FormData,
): Promise<BriefFormState> {
  const briefId = formData.get('briefId')
  if (typeof briefId !== 'string') return errorState('invalid_input')
  return startRun(briefId, String(formData.get('idempotencyKey') ?? crypto.randomUUID()))
}

async function startRun(briefId: string, idempotencyKey: string): Promise<BriefFormState> {
  const actor = await requireActor()
  if (!actor.ok) return errorState(actor.reason)
  const run = await generateVariants(actor.value, { briefId, idempotencyKey })
  if (!run.ok) return errorState(run.reason)
  enqueueVariantGeneration(run.value.runId)
  redirect(`/studio?run=${run.value.runId}`)
}

export type SaveVariantsResult =
  { ok: true; adIds: readonly string[] } | { ok: false; reason: StudioReason; message: UserMessage }

export async function saveVariantsAction(input: unknown): Promise<SaveVariantsResult> {
  const actor = await requireActor()
  if (!actor.ok) return { ok: false, reason: actor.reason, message: messages.studio[actor.reason] }
  const parsed = saveVariantsAsAdsInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input', message: messages.studio.invalid_input }
  const saved = await saveVariantsAsAds(actor.value, parsed.data)
  return saved.ok
    ? { ok: true, adIds: saved.value.adIds }
    : { ok: false, reason: saved.reason, message: messages.studio[saved.reason] }
}
