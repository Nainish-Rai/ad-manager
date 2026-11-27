'use server'

import { revalidatePath } from 'next/cache'

import { requireOperator } from '@/server/auth'
import {
  approveRuleChange,
  draftRuleChanges,
  rejectRuleChange,
  resumeRecheck,
  setPolicyFlag,
  type PackBump,
} from '@/server/services/rules'
import { enqueueRecheck } from '@/server/workflows/recheck'

import { messages, type UserMessage } from '../shared/messages'
import { AUTHORITY_LABELS } from './copy'

export type AdminActionState =
  { status: 'idle' } | { status: 'done'; message: string } | { status: 'error'; message: UserMessage }

/** Approve: bumps the Rule Pack version, then re-checks Approved Ads after the response. */
export async function approveRuleChangeAction(
  previous: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.rules[operator.reason] }
  const result = await approveRuleChange(operator.value, {
    ruleChangeId: String(form.get('ruleChangeId') ?? ''),
    idempotencyKey: String(form.get('idempotencyKey') ?? ''),
  })
  if (!result.ok) return { status: 'error', message: messages.rules[result.reason] }
  return bumped(result.value, String(form.get('authority') ?? ''))
}

export async function rejectRuleChangeAction(
  previous: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.rules[operator.reason] }
  const result = await rejectRuleChange(operator.value, {
    ruleChangeId: String(form.get('ruleChangeId') ?? ''),
    reason: String(form.get('reason') ?? ''),
  })
  if (!result.ok) return { status: 'error', message: messages.rules[result.reason] }
  revalidatePath('/admin')
  return { status: 'done', message: 'Rejected. The Rule Pack version is unchanged.' }
}

export async function setPolicyFlagAction(
  previous: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.rules[operator.reason] }
  const result = await setPolicyFlag(operator.value, {
    rulePackId: String(form.get('rulePackId') ?? ''),
    key: String(form.get('key') ?? ''),
    enabled: form.get('enabled') === 'true',
  })
  if (!result.ok) return { status: 'error', message: messages.rules[result.reason] }
  return bumped(result.value, String(form.get('authority') ?? ''))
}

/** "Draft changes": AI drafting waits for the model (up to a minute or two), then the queue re-reads. */
export async function draftRuleChangesAction(
  previous: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.rules[operator.reason] }
  const result = await draftRuleChanges(operator.value, {
    regulatoryUpdateId: String(form.get('regulatoryUpdateId') ?? ''),
  })
  revalidatePath('/admin')
  if (!result.ok) return { status: 'error', message: messages.rules[result.reason] }
  const { drafted } = result.value
  return {
    status: 'done',
    message:
      drafted === 0
        ? 'No Rule changes needed for this update.'
        : `Drafted ${drafted} Rule ${drafted === 1 ? 'change' : 'changes'}; review them in the queue.`,
  }
}

export async function resumeRecheckAction(
  previous: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.rules[operator.reason] }
  const result = await resumeRecheck(operator.value, { recheckRunId: String(form.get('recheckRunId') ?? '') })
  if (!result.ok) return { status: 'error', message: messages.rules[result.reason] }
  enqueueRecheck(result.value.recheckRunId)
  revalidatePath('/admin')
  return { status: 'done', message: 'Re-check resumed.' }
}

function bumped(bump: PackBump, authority: string): AdminActionState {
  enqueueRecheck(bump.recheckRunId)
  revalidatePath('/admin')
  const label = AUTHORITY_LABELS[authority as keyof typeof AUTHORITY_LABELS] ?? 'The'
  return {
    status: 'done',
    message: `${label} Rule Pack is now version ${bump.version}. Re-checking Approved Ads.`,
  }
}
