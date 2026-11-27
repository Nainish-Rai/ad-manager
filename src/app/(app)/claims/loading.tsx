import { ClaimsScreen } from '@/features/claims/claims-screen'

export default function Loading() {
  return <ClaimsScreen state={{ status: 'loading' }} />
}
