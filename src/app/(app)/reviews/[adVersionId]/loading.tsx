import { ReviewScreen } from '@/features/reviews/review-screen'

export default function Loading() {
  return <ReviewScreen state={{ status: 'loading' }} />
}
