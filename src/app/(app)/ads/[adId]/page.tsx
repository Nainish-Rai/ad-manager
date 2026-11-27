import { AdEditorScreen } from '@/features/ads/ad-editor-screen'
import { adWorkspaceState } from '@/features/ads/view-state'

export default async function Page(props: { params: Promise<{ adId: string }> }) {
  const { adId } = await props.params
  return <AdEditorScreen state={await adWorkspaceState(adId)} />
}
