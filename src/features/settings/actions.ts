'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { requireActor } from '@/server/auth'
import {
  confirmProductProfile,
  confirmProductProfileInput,
  createBrand,
  createBrandInput,
  renameBrand,
  renameBrandInput,
  updateProductProfile,
  updateProductProfileInput,
} from '@/server/services/brands'

import { messages, type UserMessage } from '../shared/messages'

export type FormState = { status: 'idle' } | { status: 'saved' } | { status: 'error'; message: UserMessage }

export async function createBrandAction(previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = createBrandInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.brands.invalid_input }
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.brands[actor.reason] }
  const result = await createBrand(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.brands[result.reason] }
  redirect(`/settings/brands/${result.value.brandId}`)
}

export async function renameBrandAction(previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = renameBrandInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.brands.invalid_input }
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.brands[actor.reason] }
  const result = await renameBrand(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.brands[result.reason] }
  refresh()
  return { status: 'saved' }
}

const UNKNOWN = ''

/** The profile form sends every fact; an empty choice or blank text clears it back to unknown. */
const profileForm = z.object({
  brandId: z.string(),
  expectedVersion: z.coerce.number().int(),
  prescription: z.enum(['yes', 'no', UNKNOWN]),
  compounded: z.enum(['yes', 'no', UNKNOWN]),
  compoundingPharmacy: z.string(),
  activeIngredient: z.string(),
  relatedBrandNameDrug: z.string(),
  certificationStatus: z.enum(['none', 'pending', 'certified', UNKNOWN]),
  requiredDisclosures: z.string(),
  safetyInformation: z.string(),
})

function yesNo(value: 'yes' | 'no' | typeof UNKNOWN): boolean | null {
  return value === UNKNOWN ? null : value === 'yes'
}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export async function updateProductProfileAction(
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const form = profileForm.safeParse(Object.fromEntries(formData))
  if (!form.success) return { status: 'error', message: messages.brands.invalid_input }
  const parsed = updateProductProfileInput.safeParse({
    ...form.data,
    prescription: yesNo(form.data.prescription),
    compounded: yesNo(form.data.compounded),
    certificationStatus: form.data.certificationStatus || null,
    requiredDisclosures: lines(form.data.requiredDisclosures),
  })
  if (!parsed.success) return { status: 'error', message: messages.brands.invalid_input }
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.brands[actor.reason] }
  const result = await updateProductProfile(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.brands[result.reason] }
  refresh()
  return { status: 'saved' }
}

export async function confirmProductProfileAction(
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = confirmProductProfileInput.safeParse({
    brandId: formData.get('brandId'),
    expectedVersion: Number(formData.get('expectedVersion')),
  })
  if (!parsed.success) return { status: 'error', message: messages.brands.invalid_input }
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.brands[actor.reason] }
  const result = await confirmProductProfile(actor.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.brands[result.reason] }
  refresh()
  return { status: 'saved' }
}
