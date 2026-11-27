import type { PendingInvitation } from '@/server/auth'
import type { Role } from '@/server/domain/roles'
import { Field } from '@/ui/field'

import { signUpWithInvitationAction } from './actions'
import { AuthForm } from './auth-form'
import { AuthFrame } from './auth-frame'

const ROLE_LABELS: Record<Role, string> = { marketer: 'Marketer', reviewer: 'Reviewer', admin: 'Admin' }

/** Sign-up for someone invited to an existing Organization. */
export function InviteeSignUpScreen({ invitation }: { invitation: PendingInvitation }) {
  return (
    <AuthFrame
      title={`Join ${invitation.organizationName}`}
      description={`You were invited as ${ROLE_LABELS[invitation.role]} with ${invitation.email}.`}
    >
      <AuthForm action={signUpWithInvitationAction} submitLabel="Join Organization">
        <input type="hidden" name="invitationId" value={invitation.id} />
        <Field id="name" name="name" label="Your name" autoComplete="name" required />
        <Field
          id="password"
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </AuthForm>
    </AuthFrame>
  )
}
