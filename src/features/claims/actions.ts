'use server'

import { revalidatePath } from 'next/cache'

import { requireActor } from '@/server/auth'
import {
  createApprovedClaim,
  createApprovedClaimInput,
  previewAdClaims,
  previewAdClaimsInput,
  retireApprovedClaim,
  retireApprovedClaimInput,
  updateApprovedClaim,
  updateApprovedClaimInput,
  uploadSourceDocument,
  uploadSourceDocumentInput,
  type AdClaimsPreview,
} from '@/server/services/claims'

import { messages, type UserMessage } from '../shared/messages'

export type FormState =
  { status: 'idle' } | { status: 'error'; message: UserMessage } | { status: 'saved'; at: number }

export type PreviewState =
  | { status: 'idle' }
  | { status: 'error'; message: UserMessage }
  | { status: 'done'; preview: AdClaimsPreview }

const CLAIMS_PATH = '/claims'

export async function uploadSourceDocumentAction(
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.claims[actor.reason] }
  const file = formData.get('file')
  // A form submitted without choosing a file sends an empty, nameless File.
  if (file instanceof File && file.size === 0)
    return { status: 'error', message: messages.claims.invalid_input }
  const parsed = uploadSourceDocumentInput.safeParse({ ...Object.fromEntries(formData), file })
  if (!parsed.success) return { status: 'error', message: messages.claims.invalid_input }
  const result = await uploadSourceDocument(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.claims[result.reason] }
  revalidatePath(CLAIMS_PATH)
  return { status: 'saved', at: Date.now() }
}

export async function createApprovedClaimAction(previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.claims[actor.reason] }
  const parsed = createApprovedClaimInput.safeParse(withPage(formData))
  if (!parsed.success) return { status: 'error', message: messages.claims.invalid_input }
  const result = await createApprovedClaim(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.claims[result.reason] }
  revalidatePath(CLAIMS_PATH)
  return { status: 'saved', at: Date.now() }
}

export async function updateApprovedClaimAction(previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.claims[actor.reason] }
  const parsed = updateApprovedClaimInput.safeParse(withPage(formData))
  if (!parsed.success) return { status: 'error', message: messages.claims.invalid_input }
  const result = await updateApprovedClaim(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.claims[result.reason] }
  revalidatePath(CLAIMS_PATH)
  return { status: 'saved', at: Date.now() }
}

export async function retireApprovedClaimAction(previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.claims[actor.reason] }
  const parsed = retireApprovedClaimInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.claims.invalid_input }
  const result = await retireApprovedClaim(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.claims[result.reason] }
  revalidatePath(CLAIMS_PATH)
  return { status: 'saved', at: Date.now() }
}

export async function previewAdClaimsAction(
  previous: PreviewState,
  formData: FormData,
): Promise<PreviewState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.claims[actor.reason] }
  const parsed = previewAdClaimsInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.claims.invalid_input }
  const result = await previewAdClaims(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.claims[result.reason] }
  return { status: 'done', preview: result.value }
}

function withPage(formData: FormData) {
  const fields = Object.fromEntries(formData)
  return { ...fields, sourcePage: Number(fields.sourcePage) }
}
