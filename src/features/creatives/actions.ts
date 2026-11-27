'use server'

import { requireActor } from '@/server/auth'
import {
  getCreativeReading,
  uploadCreative,
  uploadCreativeInput,
  type ImageReading,
} from '@/server/services/creatives'

import { messages, type UserMessage } from '../shared/messages'

export type UploadCreativeOutcome =
  { status: 'uploaded'; adVersionId: string; imagePath: string } | { status: 'error'; message: UserMessage }

export async function uploadCreativeAction(formData: FormData): Promise<UploadCreativeOutcome> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.creatives[actor.reason] }
  const parsed = uploadCreativeInput.safeParse({
    adId: formData.get('adId'),
    expectedAdVersionId: formData.get('expectedAdVersionId'),
    file: formData.get('file'),
  })
  if (!parsed.success) return { status: 'error', message: messages.creatives.invalid_input }
  const result = await uploadCreative(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.creatives[result.reason] }
  return { status: 'uploaded', ...result.value }
}

export type ReadCreativeOutcome =
  { status: 'read'; reading: ImageReading } | { status: 'error'; message: UserMessage }

export async function readCreativeAction(path: string): Promise<ReadCreativeOutcome> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.creatives[actor.reason] }
  const result = await getCreativeReading(actor.value, { path })
  if (!result.ok) return { status: 'error', message: messages.creatives[result.reason] }
  return { status: 'read', reading: result.value }
}
