import { InboxScreen } from '@/features/notifications/inbox-screen'

export default function Loading() {
  return <InboxScreen state={{ status: 'loading' }} />
}
