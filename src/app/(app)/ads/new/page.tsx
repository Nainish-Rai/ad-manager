import { NewAdScreen } from '@/features/ads/new-ad-screen'
import { newAdState } from '@/features/ads/view-state'

export default async function Page() {
  return <NewAdScreen state={await newAdState()} />
}
