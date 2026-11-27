import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'

import { err, ok, type Result } from '../domain/result'
import type { Actor, Role } from '../domain/roles'
import { auth } from './auth'

export type InvitationReason = 'member_already_exists' | 'forbidden_role'

/**
 * Invite someone to the actor's Organization with a role, as a pending Better Auth invitation. Inviting an
 * email that already has a pending invitation renews it. No email is sent yet: the invitee signs up at
 * `/sign-up?invitation=<id>`.
 */
export async function inviteToOrganization(
  actor: Actor,
  input: { email: string; role: Role },
): Promise<Result<{ invitationId: string }, InvitationReason>> {
  try {
    const invitation = await auth.api.createInvitation({
      body: { email: input.email, role: input.role, organizationId: actor.organizationId, resend: true },
      headers: await headers(),
    })
    return ok({ invitationId: invitation.id })
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    const code = typeof error.body?.code === 'string' ? error.body.code : ''
    if (code.includes('ALREADY_A_MEMBER')) return err('member_already_exists')
    if (code.includes('NOT_ALLOWED')) return err('forbidden_role')
    throw new Error(`inviteToOrganization: ${code || error.message}`, { cause: error })
  }
}
