import { dismissalSlotsFor } from '@/features/reviews/dismissals/view-state'
import { ReviewScreen } from '@/features/reviews/review-screen'
import { reviewWorkspaceState } from '@/features/reviews/view-state'

export default async function Page(props: { params: Promise<{ adVersionId: string }> }) {
  const { adVersionId } = await props.params
  const [state, dismissal] = await Promise.all([
    reviewWorkspaceState(adVersionId),
    dismissalSlotsFor(adVersionId),
  ])
  return <ReviewScreen state={state} dismissal={dismissal} />
}
