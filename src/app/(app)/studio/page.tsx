import { StudioScreen } from '@/features/studio/studio-screen'
import { studioState } from '@/features/studio/view-state'

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string | string[] }> }) {
  const { run } = await searchParams
  return <StudioScreen state={await studioState(typeof run === 'string' ? run : undefined)} />
}
