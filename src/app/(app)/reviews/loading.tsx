import { ReviewsScreen } from '@/features/reviews/reviews-screen'

export default function Loading() {
  return <ReviewsScreen state={{ status: 'loading' }} />
}
