import { AdEditorScreen } from '@/features/ads/ad-editor-screen'
import { adWorkspaceState, reviewFindingsHref } from '@/features/ads/view-state'
import { ExportSection } from '@/features/exports/export-section'
import { exportPanelState } from '@/features/exports/view-state'
import { AdReviewsSection } from '@/features/reviews/ad-reviews-section'
import { adReviewOutcomesState } from '@/features/reviews/view-state'

export default async function Page(props: { params: Promise<{ adId: string }> }) {
  const { adId } = await props.params
  const reviews = await adReviewOutcomesState(adId)
  const workspace = await adWorkspaceState(adId)
  return (
    <>
      <AdEditorScreen state={workspace} reviewFindingsHref={await reviewFindingsHref(workspace)} />
      <ExportSection state={await exportPanelState(adId)} />
      {reviews.status === 'error' || reviews.status === 'denied' ? null : (
        <AdReviewsSection adId={adId} state={reviews} />
      )}
    </>
  )
}
