'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'

import { requireOperator } from '@/server/auth'
import type { Operator } from '@/server/domain/roles'
import {
  acceptEvalExample,
  acceptUnqueuedExamples,
  exportEvalSet,
  fillEvalSet,
  fixEvalExample,
  prelabelPendingExamples,
  rejectEvalExample,
  retryFailedPrelabels,
  retryPrelabel,
  reviewEvalExampleInput,
  fixEvalExampleInput,
  type EvalsReason,
} from '@/server/services/evals'
import type { Result } from '@/server/domain/result'

import { messages, type UserMessage } from '../../shared/messages'

export type LabelingActionState =
  { status: 'idle' } | { status: 'done'; summary: string } | { status: 'error'; message: UserMessage }

const LABELING_PATH = '/admin/labeling'

/** Fills the set to 150 and pre-labels new examples after the response, so the page can show progress. */
export async function fillEvalSetAction(previous: LabelingActionState): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const filled = await fillEvalSet(operator)
    if (!filled.ok) return filled
    prelabelInBackground(operator)
    const { addedViolative, addedCompliant, reusedPrelabels } = filled.value
    return {
      ok: true,
      value:
        addedViolative + addedCompliant === 0
          ? 'Nothing to add: the set is full or no unused letter quotes are left.'
          : `Added ${addedViolative} violative and ${addedCompliant} compliant examples; ${reusedPrelabels} reused stored AI labels.`,
    }
  })
}

export async function retryPrelabelAction(
  previous: LabelingActionState,
  formData: FormData,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const retried = await retryPrelabel(operator, { id: String(formData.get('id') ?? '') })
    if (!retried.ok) return retried
    prelabelInBackground(operator)
    return { ok: true, value: 'Pre-labeling again.' }
  })
}

export async function retryFailedPrelabelsAction(
  previous: LabelingActionState,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const retried = await retryFailedPrelabels(operator)
    if (!retried.ok) return retried
    prelabelInBackground(operator)
    return { ok: true, value: `Pre-labeling ${retried.value.retried} examples again.` }
  })
}

export async function acceptEvalExampleAction(
  previous: LabelingActionState,
  formData: FormData,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const parsed = reviewEvalExampleInput.safeParse(Object.fromEntries(formData))
    if (!parsed.success) return { ok: false, reason: 'invalid_input' }
    const accepted = await acceptEvalExample(operator, parsed.data)
    return accepted.ok ? { ok: true, value: 'Accepted.' } : accepted
  })
}

export async function fixEvalExampleAction(
  previous: LabelingActionState,
  formData: FormData,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const parsed = fixEvalExampleInput.safeParse(Object.fromEntries(formData))
    if (!parsed.success) return { ok: false, reason: 'invalid_input' }
    const fixed = await fixEvalExample(operator, parsed.data)
    return fixed.ok ? { ok: true, value: 'Fixed.' } : fixed
  })
}

export async function rejectEvalExampleAction(
  previous: LabelingActionState,
  formData: FormData,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const parsed = reviewEvalExampleInput.safeParse(Object.fromEntries(formData))
    if (!parsed.success) return { ok: false, reason: 'invalid_input' }
    const rejected = await rejectEvalExample(operator, parsed.data)
    return rejected.ok ? { ok: true, value: 'Rejected: dropped from the set.' } : rejected
  })
}

export async function acceptUnqueuedExamplesAction(
  previous: LabelingActionState,
): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const accepted = await acceptUnqueuedExamples(operator)
    if (!accepted.ok) return accepted
    return { ok: true, value: `Accepted ${accepted.value.accepted} AI labels not queued for the owner.` }
  })
}

export async function exportEvalSetAction(previous: LabelingActionState): Promise<LabelingActionState> {
  return asOperator(async (operator) => {
    const exported = await exportEvalSet(operator)
    if (!exported.ok) return exported
    const { exported: count, file, spotCheck } = exported.value
    const caveat = spotCheck === 'complete' ? '' : ' The owner spot-check is not complete yet.'
    return { ok: true, value: `Exported ${count} examples to ${file}.${caveat}` }
  })
}

async function asOperator(
  run: (operator: Operator) => Promise<Result<string, EvalsReason>>,
): Promise<LabelingActionState> {
  const operator = await requireOperator()
  if (!operator.ok) return { status: 'error', message: messages.evals[operator.reason] }
  const result = await run(operator.value)
  revalidatePath(LABELING_PATH)
  return result.ok
    ? { status: 'done', summary: result.value }
    : { status: 'error', message: messages.evals[result.reason] }
}

/** Pre-labeling a full set takes minutes; the screen polls while examples are pending. */
function prelabelInBackground(operator: Operator) {
  after(async () => {
    await prelabelPendingExamples(operator)
  })
}
