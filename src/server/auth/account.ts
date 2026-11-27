import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import { auth } from './auth'

export type AccountReason =
  CommonReason | 'email_taken' | 'invalid_credentials' | 'weak_password' | 'organization_not_created'

export const MIN_PASSWORD_LENGTH = 8

export const signUpInput = z.object({
  name: z.string().trim().min(1),
  email: z.email(),
  password: z.string().min(MIN_PASSWORD_LENGTH),
  organizationName: z.string().trim().min(1),
})
export type SignUpInput = z.infer<typeof signUpInput>

export const signInInput = z.object({ email: z.email(), password: z.string().min(1) })
export type SignInInput = z.infer<typeof signInInput>

export const createOrganizationInput = z.object({ organizationName: z.string().trim().min(1) })

/** Create an account with email and password, then its Organization with the person as Admin. */
export async function signUpWithEmail(
  input: SignUpInput,
): Promise<Result<{ userId: string }, AccountReason>> {
  const signUp = await createUser(input)
  if (!signUp.ok) return signUp
  const created = await createOrganizationFor(signUp.value.userId, input.organizationName)
  return created.ok ? signUp : err('organization_not_created')
}

export async function signInWithEmail(
  input: SignInInput,
): Promise<Result<{ userId: string }, AccountReason>> {
  try {
    const result = await auth.api.signInEmail({ body: input, headers: await headers() })
    return ok({ userId: result.user.id })
  } catch (error) {
    return err(reasonForAuthError(error))
  }
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() })
}

/** For a signed-in person without an Organization (for example when sign-up stopped half way). */
export async function createOrganizationFor(
  userId: string,
  organizationName: string,
): Promise<Result<{ organizationId: string }, AccountReason>> {
  try {
    const created = await auth.api.createOrganization({
      body: { name: organizationName, slug: slugFor(organizationName), userId },
    })
    return created ? ok({ organizationId: created.id }) : err('organization_not_created')
  } catch {
    return err('organization_not_created')
  }
}

async function createUser(input: SignUpInput): Promise<Result<{ userId: string }, AccountReason>> {
  try {
    const result = await auth.api.signUpEmail({
      body: { name: input.name, email: input.email, password: input.password },
      headers: await headers(),
    })
    return ok({ userId: result.user.id })
  } catch (error) {
    return err(reasonForAuthError(error))
  }
}

function reasonForAuthError(error: unknown): AccountReason {
  if (!(error instanceof APIError)) throw error
  const code = typeof error.body?.code === 'string' ? error.body.code : ''
  if (code.includes('ALREADY_EXISTS')) return 'email_taken'
  if (code.includes('PASSWORD_TOO_SHORT') || code.includes('PASSWORD_TOO_LONG')) return 'weak_password'
  if (code.includes('INVALID_EMAIL_OR_PASSWORD')) return 'invalid_credentials'
  return 'invalid_input'
}

function slugFor(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${base || 'organization'}-${crypto.randomUUID().slice(0, 8)}`
}
