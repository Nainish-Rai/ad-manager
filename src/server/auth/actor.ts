import { getSessionCookie } from 'better-auth/cookies'
import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { cache } from 'react'

import { db } from '../db/client'
import { member, organization } from '../db/schema'
import type { AuthReason } from '../domain/reasons'
import { err, ok, type Result } from '../domain/result'
import { isRole, type Actor, type Role } from '../domain/roles'
import { auth } from './auth'

/**
 * The signed-in member acting on this request, or why there is none. Pass `role` to require it.
 * One Organization per account, so the membership is the person's only one. Cached per request.
 */
export const requireActor = cache(async (role?: Role): Promise<Result<Actor, AuthReason>> => {
  const requestHeaders = await headers()
  const session = await auth.api.getSession({ headers: requestHeaders })
  if (!session) return err(getSessionCookie(requestHeaders) ? 'session_expired' : 'unauthenticated')
  const membership = await getMembership(session.user.id)
  if (!membership || !isRole(membership.role)) return err('no_organization')
  if (role && membership.role !== role) return err('forbidden_role')
  return ok({
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    organizationId: membership.organizationId,
    organizationName: membership.organizationName,
    role: membership.role,
  })
})

/** The signed-in person, whether or not they belong to an Organization yet. */
export async function requireSignedIn(): Promise<Result<{ userId: string; name: string }, AuthReason>> {
  const requestHeaders = await headers()
  const session = await auth.api.getSession({ headers: requestHeaders })
  if (!session) return err(getSessionCookie(requestHeaders) ? 'session_expired' : 'unauthenticated')
  return ok({ userId: session.user.id, name: session.user.name })
}

async function getMembership(userId: string) {
  const rows = await db
    .select({ organizationId: member.organizationId, role: member.role, organizationName: organization.name })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, userId))
    .limit(1)
  return rows[0]
}
