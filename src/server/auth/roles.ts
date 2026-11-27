import { createAccessControl } from 'better-auth/plugins/access'
import { defaultStatements } from 'better-auth/plugins/organization/access'

/** Better Auth access control for the three Organization roles. Product rules live in services, not here. */
export const accessControl = createAccessControl(defaultStatements)

const memberManagement = {
  organization: ['update'],
  member: ['create', 'update', 'delete'],
  invitation: ['create', 'cancel'],
} as const

export const organizationRoles = {
  marketer: accessControl.newRole({}),
  reviewer: accessControl.newRole({}),
  admin: accessControl.newRole(memberManagement),
}
