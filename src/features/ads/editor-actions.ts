'use server'

import { requireActor } from '@/server/auth'
import {
  getLatestDestinationScan,
  getLatestDestinationScanInput,
  type LatestDestinationScan,
} from '@/server/services/destination-scans'
import {
  getPrecedentsForRule,
  getPrecedentsForRuleInput,
  type PrecedentView,
} from '@/server/services/precedents'

import { messages, type UserMessage } from '../shared/messages'

/** Reads the Ad editor makes beside the workspace: Precedents for a Finding and the latest Destination scan. */

/** Each Finding card shows at most this many Precedents, newest letter first. */
const PRECEDENTS_PER_FINDING = 2

export type PrecedentsResult =
  { ok: true; precedents: readonly PrecedentView[] } | { ok: false; message: UserMessage }

export async function precedentsForRuleAction(input: unknown): Promise<PrecedentsResult> {
  const actor = await requireActor()
  if (!actor.ok) return { ok: false, message: messages.precedents[actor.reason] }
  const parsed = getPrecedentsForRuleInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: messages.precedents.invalid_input }
  const precedents = await getPrecedentsForRule(actor.value, parsed.data)
  return { ok: true, precedents: precedents.slice(0, PRECEDENTS_PER_FINDING) }
}

export type DestinationScanResult =
  { ok: true; latest: LatestDestinationScan } | { ok: false; message: UserMessage }

export async function latestDestinationScanAction(input: unknown): Promise<DestinationScanResult> {
  const actor = await requireActor()
  if (!actor.ok) return { ok: false, message: messages.common[actor.reason] }
  const parsed = getLatestDestinationScanInput.safeParse(input)
  if (!parsed.success) return { ok: false, message: messages.common.invalid_input }
  const latest = await getLatestDestinationScan(actor.value, parsed.data)
  return latest.ok
    ? { ok: true, latest: latest.value }
    : { ok: false, message: messages.common[latest.reason] }
}
