'use server'

import { revalidatePath } from 'next/cache'

import { requireActor } from '@/server/auth'
import { markAllNotificationsRead, markNotificationRead } from '@/server/services/notifications'

import { messages, type UserMessage } from '../shared/messages'

export type MarkReadState =
  { status: 'idle' } | { status: 'done' } | { status: 'error'; message: UserMessage }

export async function markNotificationReadAction(
  _previous: MarkReadState,
  formData: FormData,
): Promise<MarkReadState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.notifications[actor.reason] }
  const marked = await markNotificationRead(actor.value, {
    notificationId: String(formData.get('notificationId') ?? ''),
  })
  if (!marked.ok) return { status: 'error', message: messages.notifications[marked.reason] }
  revalidatePath('/inbox')
  return { status: 'done' }
}

/** "Mark all as read" covers the notifications on screen, sent as hidden ids. */
export async function markAllNotificationsReadAction(
  _previous: MarkReadState,
  formData: FormData,
): Promise<MarkReadState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.notifications[actor.reason] }
  const marked = await markAllNotificationsRead(actor.value, {
    notificationIds: formData.getAll('notificationId').map(String),
  })
  if (!marked.ok) return { status: 'error', message: messages.notifications[marked.reason] }
  revalidatePath('/inbox')
  return { status: 'done' }
}
