'use client'

import { useActionState } from 'react'

import { Button } from '@/ui/button'

import { Notice } from '../shared/notice'
import { markAllNotificationsReadAction, markNotificationReadAction } from './actions'

export function MarkReadButton({ notificationId }: { notificationId: string }) {
  const [state, action, pending] = useActionState(markNotificationReadAction, { status: 'idle' })
  return (
    <form action={action} className="flex flex-col items-end gap-2">
      <input type="hidden" name="notificationId" value={notificationId} />
      <Button type="submit" variant="ghost" size="xs" loading={pending} disabled={pending}>
        Mark as read
      </Button>
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
    </form>
  )
}

export function MarkAllReadButton({ notificationIds }: { notificationIds: string[] }) {
  const [state, action, pending] = useActionState(markAllNotificationsReadAction, { status: 'idle' })
  return (
    <form action={action} className="flex flex-col items-end gap-2">
      {notificationIds.map((id) => (
        <input key={id} type="hidden" name="notificationId" value={id} />
      ))}
      <Button type="submit" variant="outline" size="sm" loading={pending} disabled={pending}>
        Mark all as read
      </Button>
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
    </form>
  )
}
