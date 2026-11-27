import { InvitationInvalidScreen } from '@/features/auth/invitation-invalid-screen'
import { InviteeSignUpScreen } from '@/features/auth/invitee-sign-up-screen'
import { SignUpScreen } from '@/features/auth/sign-up-screen'
import { getInvitation } from '@/server/auth'

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string }>
}) {
  const { invitation: invitationId } = await searchParams
  if (!invitationId) return <SignUpScreen />
  const invitation = await getInvitation(invitationId)
  return invitation.ok ? <InviteeSignUpScreen invitation={invitation.value} /> : <InvitationInvalidScreen />
}
