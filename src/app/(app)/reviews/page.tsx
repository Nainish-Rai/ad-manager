import { ReviewsScreen } from '@/features/reviews/reviews-screen'
import { reviewQueueState } from '@/features/reviews/view-state'

export default async function Page() {
  return <ReviewsScreen state={await reviewQueueState()} />
}
