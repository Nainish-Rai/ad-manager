'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'

import { requireActor } from '@/server/auth'
import { startRegulatoryIngest } from '@/server/services/radar'

import { messages, type UserMessage } from '../shared/messages'

export type RunIngestState =
  { status: 'idle' } | { status: 'started' } | { status: 'error'; message: UserMessage }

/** "Run ingest now": starts the run and returns at once; the Radar refreshes while it runs. */
export async function runIngestNowAction(previous: RunIngestState): Promise<RunIngestState> {
  const actor = await requireActor()
  if (!actor.ok) return { status: 'error', message: messages.radar[actor.reason] }
  const started = await startRegulatoryIngest(actor.value)
  if (!started.ok) return { status: 'error', message: messages.radar[started.reason] }
  // The run keeps going after the response; a failure is already recorded on the run row.
  after(() =>
    started.value.completion.catch((error: unknown) =>
      console.error('[regulatory ingest] manual run failed:', error instanceof Error ? error.message : error),
    ),
  )
  revalidatePath('/radar')
  return { status: 'started' }
}
