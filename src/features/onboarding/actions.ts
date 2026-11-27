'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { requireActor } from '@/server/auth'
import {
  chooseWatchedProducts,
  chooseWatchedProductsInput,
  confirmOnboardingProfile,
  confirmOnboardingProfileInput,
  finishOnboarding,
  getProfilePrefill,
  inviteReviewer,
  inviteReviewerInput,
  runSampleCheck,
  runSampleCheckInput,
  scanHomepage,
  scanHomepageInput,
  skipOnboardingStep,
  skipOnboardingStepInput,
  type ProfilePrefillView,
} from '@/server/services/onboarding'

import { messages, type UserMessage } from '../shared/messages'

export type ActionState = { status: 'idle' } | { status: 'done' } | { status: 'error'; message: UserMessage }

const invalid: ActionState = { status: 'error', message: messages.onboarding.invalid_input }

export async function scanHomepageAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = scanHomepageInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await scanHomepage(actor.value, parsed.data)
  refresh()
  return result.ok ? { status: 'done' } : failed(result.reason)
}

export async function runSampleCheckAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = runSampleCheckInput.safeParse({
    text: formData.get('text') || undefined,
    useSampleAd: formData.get('useSampleAd') === 'true' ? true : undefined,
    idempotencyKey: formData.get('idempotencyKey'),
  })
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await runSampleCheck(actor.value, parsed.data)
  if (!result.ok) return failed(result.reason)
  refresh()
  return { status: 'done' }
}

export type PrefillState =
  | { status: 'idle' }
  | { status: 'ready'; view: ProfilePrefillView }
  | { status: 'error'; message: UserMessage }

/** Reads suggested facts; nothing is saved until the Admin confirms them. */
export async function getProfilePrefillAction(): Promise<PrefillState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.onboarding[actor.reason] }
  const result = await getProfilePrefill(actor.value)
  return result.ok
    ? { status: 'ready', view: result.value }
    : { status: 'error', message: messages.onboarding[result.reason] }
}

const UNKNOWN = ''

/** The confirm form sends every fact; an empty choice or blank text leaves it unknown. */
const profileForm = z.object({
  brandId: z.string(),
  expectedVersion: z.coerce.number().int(),
  idempotencyKey: z.string(),
  prescription: z.enum(['yes', 'no', UNKNOWN]),
  compounded: z.enum(['yes', 'no', UNKNOWN]),
  compoundingPharmacy: z.string(),
  activeIngredient: z.string(),
  relatedBrandNameDrug: z.string(),
  certificationStatus: z.enum(['none', 'pending', 'certified', UNKNOWN]),
  requiredDisclosures: z.string(),
  safetyInformation: z.string(),
})

export async function confirmProfileAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const form = profileForm.safeParse(Object.fromEntries(formData))
  if (!form.success) return invalid
  const parsed = confirmOnboardingProfileInput.safeParse({
    ...form.data,
    prescription: yesNo(form.data.prescription),
    compounded: yesNo(form.data.compounded),
    certificationStatus: form.data.certificationStatus === UNKNOWN ? null : form.data.certificationStatus,
    requiredDisclosures: lines(form.data.requiredDisclosures),
  })
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await confirmOnboardingProfile(actor.value, parsed.data)
  refresh()
  return result.ok ? { status: 'done' } : failed(result.reason)
}

export async function inviteReviewerAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = inviteReviewerInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await inviteReviewer(actor.value, parsed.data)
  if (!result.ok) return failed(result.reason)
  refresh()
  return { status: 'done' }
}

export async function chooseWatchesAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const typed = String(formData.get('other') ?? '')
    .split(',')
    .map((topic) => topic.trim())
    .filter(Boolean)
  const parsed = chooseWatchedProductsInput.safeParse({
    topics: [...formData.getAll('topic').map(String), ...typed],
  })
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await chooseWatchedProducts(actor.value, parsed.data)
  if (!result.ok) return failed(result.reason)
  refresh()
  return { status: 'done' }
}

export async function skipStepAction(previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = skipOnboardingStepInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return invalid
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await skipOnboardingStep(actor.value, parsed.data)
  if (!result.ok) return failed(result.reason)
  refresh()
  return { status: 'done' }
}

export async function finishOnboardingAction(): Promise<ActionState> {
  const actor = await requireActor()
  if (!actor.ok) return failed(actor.reason)
  const result = await finishOnboarding(actor.value)
  if (!result.ok) return failed(result.reason)
  redirect('/dashboard')
}

function failed(reason: keyof typeof messages.onboarding): ActionState {
  return { status: 'error', message: messages.onboarding[reason] }
}

function yesNo(value: 'yes' | 'no' | typeof UNKNOWN): boolean | null {
  return value === UNKNOWN ? null : value === 'yes'
}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}
