/** Reasons any service can return. Each area's Reason union adds its own on top of these. */

export type AuthReason =
  'unauthenticated' | 'session_expired' | 'no_organization' | 'forbidden_role' | 'not_operator'

export type CommonReason = AuthReason | 'not_implemented' | 'invalid_input' | 'not_found' | 'stale_version'
