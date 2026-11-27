import { AdsScreen } from '@/features/ads/ads-screen'
import { adListState, parseAdListFilter } from '@/features/ads/view-state'

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const filter = parseAdListFilter(await searchParams)
  const { state, canCreate } = await adListState(filter)
  return <AdsScreen state={state} canCreate={canCreate} filter={filter} />
}
