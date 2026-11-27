import { APIError } from 'better-auth/api'
import { eq } from 'drizzle-orm'

import { db } from '../db/client'
import { member, session } from '../db/schema'

/** The person's Organization, if they have one. */
export async function organizationIdFor(userId: string): Promise<string | undefined> {
  const rows = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
  return rows[0]?.organizationId
}

/** Make a just-joined Organization active on the person's open sessions (sign-up creates the session first). */
export async function activateOrganization(userId: string, organizationId: string): Promise<void> {
  await db.update(session).set({ activeOrganizationId: organizationId }).where(eq(session.userId, userId))
}

/** One Organization per person (#1): Better Auth hooks call this before adding a member or accepting an invite. */
export async function rejectSecondMembership({ userId }: { userId: string }): Promise<void> {
  const existing = await db.select({ id: member.id }).from(member).where(eq(member.userId, userId)).limit(1)
  if (existing.length > 0) {
    throw new APIError('BAD_REQUEST', {
      code: 'ALREADY_IN_ORGANIZATION',
      message: 'This person already belongs to an Organization.',
    })
  }
}
