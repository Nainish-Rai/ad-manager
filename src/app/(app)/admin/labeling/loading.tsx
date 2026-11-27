import { LabelingScreen } from '@/features/admin/labeling/labeling-screen'

export default function Loading() {
  return <LabelingScreen state={{ status: 'loading' }} />
}
