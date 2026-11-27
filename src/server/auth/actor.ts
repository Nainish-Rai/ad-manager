import { getSessionCookie } from 'better-auth/cookies'
import { asc, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { cache } from 'react'

import { db } from '../db/client'
import { member, organization } from '../db/schema'
import type { AuthReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import { isRole, type Actor, type Operator, type Role } from '../domain/roles'
import { auth } from './auth'

type SignedIn = { userId: string; name: string; email: string }

/**
 * The signed-in member acting on this request, or why there is none. Pass `role` to require it.
 * One Organization per person (member.user_id is unique). Cached per request.
 */
export const requireActor = cache(async (role?: Role): Promise<Result<Actor, AuthReason>> => {
  const signedIn = await requireSignedIn()
  if (!signedIn.ok) return signedIn
  const membership = await getMembership(signedIn.value.userId)
  if (!membership || !isRole(membership.role)) return err('no_organization')
  if (role && membership.role !== role) return err('forbidden_role')
  return ok({
    ...signedIn.value,
    organizationId: membership.organizationId,
    organizationName: membership.organizationName,
    role: membership.role,
  })
})

/** The signed-in person, whether or not they belong to an Organization yet. */
export const requireSignedIn = cache(async (): Promise<Result<SignedIn, AuthReason>> => {
  const requestHeaders = await headers()
  const session = await auth.api.getSession({ headers: requestHeaders })
  if (!session) return err(getSessionCookie(requestHeaders) ? 'session_expired' : 'unauthenticated')
  return ok({ userId: session.user.id, name: session.user.name, email: session.user.email })
})

/** One of our concierge operators, listed in `OPERATOR_EMAILS`. Operators act across Organizations. */
export async function requireOperator(): Promise<Result<Operator, AuthReason>> {
  const signedIn = await requireSignedIn()
  if (!signedIn.ok) return signedIn
  return isOperatorEmail(signedIn.value.email) ? ok(signedIn.value) : err('not_operator')
}

export function isOperatorEmail(email: string): boolean {
  return operatorEmails().has(email.trim().toLowerCase())
}

function operatorEmails(): Set<string> {
  const listed = (process.env.OPERATOR_EMAILS || '').split(',')
  return new Set(listed.map((email) => email.trim().toLowerCase()).filter(Boolean))
}

async function getMembership(userId: string) {
  const rows = await db
    .select({ organizationId: member.organizationId, role: member.role, organizationName: organization.name })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt))
  return rows[0]
}
