import { PerformanceScreen } from '@/features/performance/performance-screen'
import { performanceState } from '@/features/performance/view-state'

export default async function Page() {
  return <PerformanceScreen state={await performanceState()} />
}
