import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { organization } from 'better-auth/plugins'

import { db } from '../db/client'
import * as schema from '../db/schema'
import { organizationIdFor, rejectSecondMembership } from './organization'
import { accessControl, organizationRoles } from './roles'

/** Local-only MVP: defaults to the dev server's URL when BETTER_AUTH_URL is unset. */
const DEFAULT_BASE_URL = 'http://localhost:3000'

/** Better Auth instance. Only `src/server/auth` and the auth route handler use it directly. */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || DEFAULT_BASE_URL,
  // A blank value from .env.example counts as unset.
  secret: process.env.BETTER_AUTH_SECRET || undefined,
  database: drizzleAdapter(db, { provider: 'sqlite', schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  databaseHooks: {
    // One Organization per person, so every session starts with it active; Better Auth's organization
    // endpoints (invite, members) act on the active Organization.
    session: {
      create: {
        before: async (session) => ({
          data: { ...session, activeOrganizationId: (await organizationIdFor(session.userId)) ?? null },
        }),
      },
    },
  },
  plugins: [
    organization({
      ac: accessControl,
      roles: organizationRoles,
      creatorRole: 'admin',
      // One Organization per account for now (#1, Implementation Decisions).
      organizationLimit: 1,
      organizationHooks: {
        beforeAddMember: async ({ user }) => rejectSecondMembership({ userId: user.id }),
        beforeAcceptInvitation: async ({ user }) => rejectSecondMembership({ userId: user.id }),
      },
    }),
    nextCookies(),
  ],
})
