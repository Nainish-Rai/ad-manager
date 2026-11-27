import { AdsScreen } from '@/features/ads/ads-screen'
import { adListState } from '@/features/ads/view-state'

export default async function Page() {
  const { state, canCreate } = await adListState()
  return <AdsScreen state={state} canCreate={canCreate} />
}
