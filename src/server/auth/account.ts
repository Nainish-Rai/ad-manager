import { APIError } from 'better-auth/api'
import { and, eq, gt } from 'drizzle-orm'
import { headers } from 'next/headers'
import { z } from 'zod'

import { db } from '../db/client'
import { invitation, organization } from '../db/schema'
import type { CommonReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import { isRole, type Role } from '../domain/roles'
import { auth } from './auth'
import { activateOrganization } from './organization'

export type AccountReason =
  | CommonReason
  | 'email_taken'
  | 'invalid_credentials'
  | 'weak_password'
  | 'organization_not_created'
  | 'invitation_invalid'
  | 'already_in_organization'

export const MIN_PASSWORD_LENGTH = 8

/** A company website as typed: `acme.com` is read as `https://acme.com`. */
export const websiteInput = z
  .string()
  .trim()
  .min(1)
  .transform((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`))
  .pipe(z.url({ protocol: /^https?$/ }))

export const signUpInput = z.object({
  /** Optional: sign-up asks only email, password, Organization name and website (#14); defaults from the email. */
  name: z.string().trim().min(1).optional(),
  email: z.email(),
  password: z.string().min(MIN_PASSWORD_LENGTH),
  organizationName: z.string().trim().min(1),
  website: websiteInput,
})
export type SignUpInput = z.infer<typeof signUpInput>

export const signInInput = z.object({ email: z.email(), password: z.string().min(1) })
export type SignInInput = z.infer<typeof signInInput>

export const createOrganizationInput = z.object({ organizationName: z.string().trim().min(1) })

export const signUpWithInvitationInput = z.object({
  invitationId: z.string().min(1),
  name: z.string().trim().min(1),
  password: z.string().min(MIN_PASSWORD_LENGTH),
})
export type SignUpWithInvitationInput = z.infer<typeof signUpWithInvitationInput>

export type PendingInvitation = {
  id: string
  email: string
  organizationId: string
  organizationName: string
  role: Role
}

/** A pending, unexpired invitation, for the invitee sign-up page. */
export async function getInvitation(invitationId: string): Promise<Result<PendingInvitation, AccountReason>> {
  const rows = await db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      organizationId: invitation.organizationId,
      organizationName: organization.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(invitation.organizationId, organization.id))
    .where(
      and(
        eq(invitation.id, invitationId),
        eq(invitation.status, 'pending'),
        gt(invitation.expiresAt, new Date()),
      ),
    )
  const row = rows[0]
  if (!row || !row.role || !isRole(row.role)) return err('invitation_invalid')
  return ok({ ...row, role: row.role })
}

/**
 * An invitee's sign-up: create the account with the invited email and join the inviting Organization with
 * the invited role. It never creates an Organization.
 */
export async function signUpWithInvitation(
  input: SignUpWithInvitationInput,
): Promise<Result<{ userId: string }, AccountReason>> {
  const pending = await getInvitation(input.invitationId)
  if (!pending.ok) return pending
  const signUp = await createUser({ name: input.name, email: pending.value.email, password: input.password })
  if (!signUp.ok) return signUp
  const joined = await joinOrganization(signUp.value.userId, pending.value)
  return joined.ok ? signUp : joined
}

async function joinOrganization(
  userId: string,
  pending: PendingInvitation,
): Promise<Result<true, AccountReason>> {
  try {
    await auth.api.addMember({ body: { userId, organizationId: pending.organizationId, role: pending.role } })
  } catch (error) {
    if (error instanceof APIError) return err('already_in_organization')
    throw error
  }
  await db.update(invitation).set({ status: 'accepted' }).where(eq(invitation.id, pending.id))
  await activateOrganization(userId, pending.organizationId)
  return ok(true)
}

/** Create an account with email and password, then its Organization with the person as Admin. */
export async function signUpWithEmail(
  input: SignUpInput,
): Promise<Result<{ userId: string }, AccountReason>> {
  const signUp = await createUser({ ...input, name: input.name ?? nameFromEmail(input.email) })
  if (!signUp.ok) return signUp
  const created = await createOrganizationFor(signUp.value.userId, input.organizationName, {
    website: input.website,
  })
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
  metadata?: OrganizationMetadata,
): Promise<Result<{ organizationId: string }, AccountReason>> {
  try {
    const created = await auth.api.createOrganization({
      body: { name: organizationName, slug: slugFor(organizationName), userId, metadata },
    })
    if (!created) return err('organization_not_created')
    await activateOrganization(userId, created.id)
    return ok({ organizationId: created.id })
  } catch {
    return err('organization_not_created')
  }
}

async function createUser(input: {
  name: string
  email: string
  password: string
}): Promise<Result<{ userId: string }, AccountReason>> {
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
  if (code.includes('ALREADY_IN_ORGANIZATION') || code.includes('ORGANIZATION_MEMBERSHIP_LIMIT')) {
    return 'already_in_organization'
  }
  return 'invalid_input'
}

/** What sign-up records on the Organization: the company website onboarding scans first (#14). */
export type OrganizationMetadata = { website: string }

function nameFromEmail(email: string): string {
  return email.split('@')[0] || email
}

function slugFor(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${base || 'organization'}-${crypto.randomUUID().slice(0, 8)}`
}
