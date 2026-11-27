import { Field } from '@/ui/field'

import { messages } from '../shared/messages'
import { createOrganizationAction } from './actions'
import { AuthForm } from './auth-form'
import { AuthFrame } from './auth-frame'

/** Signed in, but not a member of any Organization. */
export function NoOrganizationScreen() {
  const copy = messages.common.no_organization
  return (
    <AuthFrame title={copy.title} description={copy.action}>
      <AuthForm action={createOrganizationAction} submitLabel="Create Organization">
        <Field id="organizationName" name="organizationName" label="Organization name" required />
      </AuthForm>
    </AuthFrame>
  )
}
