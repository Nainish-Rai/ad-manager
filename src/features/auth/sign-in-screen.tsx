import Link from 'next/link'

import { Field } from '@/ui/field'

import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { signInAction } from './actions'
import { AuthForm } from './auth-form'
import { AuthFrame } from './auth-frame'

export function SignInScreen({ sessionExpired }: { sessionExpired: boolean }) {
  const expired = messages.common.session_expired
  return (
    <AuthFrame title="Sign in" description="Use your work email and password.">
      {sessionExpired ? (
        <Notice tone="info">
          <span className="font-medium">{expired.title}</span> {expired.action}
        </Notice>
      ) : null}
      <AuthForm action={signInAction} submitLabel="Sign in">
        <Field id="email" name="email" label="Work email" type="email" autoComplete="email" required />
        <Field
          id="password"
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
        />
      </AuthForm>
      <p className="text-muted-foreground text-center">
        New here?{' '}
        <Link href="/sign-up" className="text-foreground underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </AuthFrame>
  )
}
