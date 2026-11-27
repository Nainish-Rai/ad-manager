'use server'

import { revalidatePath } from 'next/cache'

import { requireActor } from '@/server/auth'
import {
  importPerformanceCsv,
  importPerformanceCsvInput,
  type PerformanceReason,
} from '@/server/services/performance'

import { messages, type UserMessage } from '../shared/messages'

export type ImportFormState =
  | { status: 'idle' }
  | { status: 'imported'; fileName: string; matchedAdCount: number; unmatchedRowCount: number }
  | { status: 'error'; message: UserMessage }

function errorState(reason: PerformanceReason): ImportFormState {
  return { status: 'error', message: messages.performance[reason] }
}

/** Imports the chosen CSV; the screen re-reads the stored import, its metrics and unmatched rows. */
export async function importPerformanceCsvAction(
  previous: ImportFormState,
  formData: FormData,
): Promise<ImportFormState> {
  const actor = await requireActor()
  if (!actor.ok) return errorState(actor.reason)
  const parsed = importPerformanceCsvInput.safeParse({ file: formData.get('file') })
  if (!parsed.success || parsed.data.file.size === 0) return errorState('invalid_input')
  const imported = await importPerformanceCsv(actor.value, parsed.data)
  if (!imported.ok) return errorState(imported.reason)
  revalidatePath('/performance')
  return { status: 'imported', fileName: parsed.data.file.name, ...imported.value }
}
