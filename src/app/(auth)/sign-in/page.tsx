import { SignInScreen } from '@/features/auth/sign-in-screen'

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams
  return <SignInScreen sessionExpired={reason === 'session_expired'} />
}
