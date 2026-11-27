import { InboxScreen } from '@/features/notifications/inbox-screen'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getInbox, getInboxInput, type CatchUpGap } from '@/server/services/notifications'

const GAP_COPY: Record<CatchUpGap, string> = {
  events: 'new review notifications could not be prepared',
  digests: 'digests could not be prepared',
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const actor = await requireActor()
  if (!actor.ok) {
    return <InboxScreen state={{ status: 'denied', message: messages.notifications[actor.reason] }} />
  }
  const filters = getInboxInput.parse(await searchParams)
  const view = await getInbox(actor.value, filters)
  if (view.totalCount === 0 && view.catchUp.status === 'complete') {
    return <InboxScreen state={{ status: 'empty' }} digests={view.digests} />
  }
  return (
    <InboxScreen
      filters={filters}
      state={
        view.catchUp.status === 'partial'
          ? { status: 'partial', data: view, gaps: view.catchUp.gaps.map((gap) => GAP_COPY[gap]) }
          : { status: 'success', data: view }
      }
    />
  )
}
