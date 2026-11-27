import { ReviewScreen } from '@/features/reviews/review-screen'
import { reviewWorkspaceState } from '@/features/reviews/view-state'

export default async function Page(props: { params: Promise<{ adVersionId: string }> }) {
  const { adVersionId } = await props.params
  return <ReviewScreen state={await reviewWorkspaceState(adVersionId)} />
}
