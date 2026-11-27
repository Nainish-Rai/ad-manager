import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'

import { err, ok, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'
import { auth } from './auth'

/**
 * Re-enter the password before a signature (#1 story 51). Verifies it for the signed-in session, which
 * must belong to `actor`, so nobody signs on someone else's behalf.
 */
export async function reauthenticate(actor: Actor, password: string): Promise<Result<true, 'reauth_failed'>> {
  const requestHeaders = await headers()
  try {
    const session = await auth.api.getSession({ headers: requestHeaders })
    if (!session || session.user.id !== actor.userId) return err('reauth_failed')
    await auth.api.verifyPassword({ body: { password }, headers: requestHeaders })
    return ok(true)
  } catch (error) {
    if (error instanceof APIError) return err('reauth_failed')
    throw error
  }
}
