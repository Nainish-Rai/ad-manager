import { DashboardScreen } from '@/features/dashboard/dashboard-screen'
import { dashboardState } from '@/features/dashboard/view-state'

export default async function Page() {
  const { state, canOnboard } = await dashboardState()
  return <DashboardScreen state={state} canOnboard={canOnboard} />
}
