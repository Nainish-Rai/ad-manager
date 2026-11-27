export const ROLES = ['marketer', 'reviewer', 'admin'] as const

export type Role = (typeof ROLES)[number]

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value)
}

/** The signed-in person a service acts for. Services take `(actor, input)`. */
export type Actor = {
  userId: string
  name: string
  email: string
  organizationId: string
  organizationName: string
  role: Role
}

/** One of our concierge team, allowed to run the global rule-change queue and Policy Flags. */
export type Operator = { userId: string; name: string; email: string }

/** A workflow acting without a person (daily ingest, re-checks after a Rule Pack bump). */
export type SystemActor = { kind: 'system'; workflow: string }
