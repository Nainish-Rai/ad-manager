import { DashboardScreen } from '@/features/dashboard/dashboard-screen'

export default function Loading() {
  return <DashboardScreen state={{ status: 'loading' }} />
}
