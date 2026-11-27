import Link from 'next/link'

import { messages } from '../shared/messages'
import { AuthFrame } from './auth-frame'

export function InvitationInvalidScreen() {
  const copy = messages.account.invitation_invalid
  return (
    <AuthFrame title={copy.title} description={copy.action}>
      <p className="text-muted-foreground text-center">
        <Link href="/sign-in" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>{' '}
        if you already have an account.
      </p>
    </AuthFrame>
  )
}
