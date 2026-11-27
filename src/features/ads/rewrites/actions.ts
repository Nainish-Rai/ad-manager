'use server'

import { requireActor } from '@/server/auth'
import type { CheckResult } from '@/server/compliance'
import {
  applyRewrite,
  applyRewriteInput,
  suggestRewrites,
  suggestRewritesInput,
  type RewritesReason,
  type RewriteView,
} from '@/server/services/rewrites'

import { messages, type UserMessage } from '../../shared/messages'

type Failure = { ok: false; reason: RewritesReason; message: UserMessage }

function failure(reason: RewritesReason): Failure {
  return { ok: false, reason, message: messages.rewrites[reason] }
}

export type SuggestRewritesResult = { ok: true; rewrites: readonly RewriteView[] } | Failure

export async function suggestRewritesAction(input: unknown): Promise<SuggestRewritesResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = suggestRewritesInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const suggested = await suggestRewrites(actor.value, parsed.data)
  return suggested.ok ? { ok: true, rewrites: suggested.value.rewrites } : failure(suggested.reason)
}

export type ApplyRewriteResult =
  | {
      ok: true
      adVersionId: string
      quickCheck: { status: 'done'; result: CheckResult } | { status: 'failed'; message: UserMessage }
    }
  | Failure

export async function applyRewriteAction(input: unknown): Promise<ApplyRewriteResult> {
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const parsed = applyRewriteInput.safeParse(input)
  if (!parsed.success) return failure('invalid_input')
  const applied = await applyRewrite(actor.value, parsed.data)
  if (!applied.ok) return failure(applied.reason)
  const { quickCheck } = applied.value
  return {
    ok: true,
    adVersionId: applied.value.adVersionId,
    quickCheck:
      quickCheck.status === 'done'
        ? quickCheck
        : { status: 'failed', message: messages.ads[quickCheck.reason] },
  }
}
