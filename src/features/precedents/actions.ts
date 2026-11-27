'use server'

import { revalidatePath } from 'next/cache'

import { requireOperator } from '@/server/auth'
import {
  linkPrecedents,
  scrapeFdaLetters,
  scrapeFdaLettersInput,
  type IngestReport,
} from '@/server/services/precedents'

import { messages, type UserMessage } from '../shared/messages'

export type ScrapeState =
  | { status: 'idle' }
  | { status: 'done'; report: IngestReport }
  | { status: 'linked'; linked: number }
  | { status: 'error'; message: UserMessage }

export async function scrapeFdaLettersAction(
  previous: ScrapeState,
  formData: FormData,
): Promise<ScrapeState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.precedents[operator.reason] }
  const parsed = scrapeFdaLettersInput.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { status: 'error', message: messages.precedents.invalid_input }
  const result = await scrapeFdaLetters(operator.value, parsed.data)
  if (!result.ok) return { status: 'error', message: messages.precedents[result.reason] }
  revalidatePath('/fda-letters')
  return { status: 'done', report: result.value }
}

export async function linkPrecedentsAction(previous: ScrapeState): Promise<ScrapeState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.precedents[operator.reason] }
  const result = await linkPrecedents(operator.value)
  if (!result.ok) return { status: 'error', message: messages.precedents[result.reason] }
  revalidatePath('/fda-letters')
  return { status: 'linked', linked: result.value.linked }
}
