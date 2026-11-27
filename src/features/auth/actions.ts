'use server'

import { redirect } from 'next/navigation'

import {
  createOrganizationFor,
  createOrganizationInput,
  requireSignedIn,
  signInInput,
  signInWithEmail,
  signOut,
  signUpInput,
  signUpWithEmail,
  signUpWithInvitation,
  signUpWithInvitationInput,
} from '@/server/auth'

import { messages, type UserMessage } from '../shared/messages'

export type FormState = { status: 'idle' } | { status: 'error'; message: UserMessage }

export async function signUpAction(previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.account.invalid_input }
  const result = await signUpWithEmail(parsed.data)
  // A half-finished sign-up is signed in; the shell asks for the Organization name again.
  if (!result.ok && result.reason !== 'organization_not_created') {
    return { status: 'error', message: messages.account[result.reason] }
  }
  // Onboarding scans the website entered here first (#14).
  redirect('/onboarding')
}

/** An invitee joins the inviting Organization with the invited role; no Organization is created. */
export async function signUpWithInvitationAction(
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = signUpWithInvitationInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.account.invalid_input }
  const result = await signUpWithInvitation(parsed.data)
  if (!result.ok) return { status: 'error', message: messages.account[result.reason] }
  redirect('/dashboard')
}

export async function signInAction(previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.account.invalid_input }
  const result = await signInWithEmail(parsed.data)
  if (!result.ok) return { status: 'error', message: messages.account[result.reason] }
  redirect('/dashboard')
}

export async function signOutAction(): Promise<void> {
  await signOut()
  redirect('/sign-in')
}

export async function createOrganizationAction(previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = createOrganizationInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.account.invalid_input }
  const signedIn = await requireSignedIn()
  if (!signedIn.ok) redirect('/sign-in')
  const created = await createOrganizationFor(signedIn.value.userId, parsed.data.organizationName)
  if (!created.ok) return { status: 'error', message: messages.account[created.reason] }
  redirect('/dashboard')
}
