import { AdminScreen } from '@/features/admin/admin-screen'

export default function Loading() {
  return <AdminScreen state={{ status: 'loading' }} />
}
