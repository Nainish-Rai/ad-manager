import Link from 'next/link'

import { Field } from '@/ui/field'

import { signUpAction } from './actions'
import { AuthForm } from './auth-form'
import { AuthFrame } from './auth-frame'

export function SignUpScreen() {
  return (
    <AuthFrame title="Create your account" description="You become the Admin of a new Organization.">
      <AuthForm action={signUpAction} submitLabel="Create account">
        <Field id="name" name="name" label="Your name" autoComplete="name" required />
        <Field id="email" name="email" label="Work email" type="email" autoComplete="email" required />
        <Field
          id="password"
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
        <Field
          id="organizationName"
          name="organizationName"
          label="Organization name"
          autoComplete="organization"
          required
        />
      </AuthForm>
      <p className="text-muted-foreground text-center">
        Already have an account?{' '}
        <Link href="/sign-in" className="text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthFrame>
  )
}
