import { MAX_FIX_LOOP_ROUNDS } from '@/server/generation/variants/limits'
import type { RunView, VariantView } from '@/server/services/studio'

import type { TaskState } from '@/ui/task-list'

/** One progress row per Variant: what it is doing and whether it is pending, in progress or settled. */
export function variantTask(variant: VariantView): { label: string; state: TaskState } {
  const name = `Variant ${variant.position + 1}`
  switch (variant.status) {
    case 'drafting':
      return { label: `${name}: waiting for the draft`, state: 'pending' }
    case 'checking':
      return { label: `${name}: checking, round ${variant.round} of ${MAX_FIX_LOOP_ROUNDS}`, state: 'active' }
    case 'done':
      return { label: `${name}: done`, state: 'done' }
    case 'done_with_findings':
      return { label: `${name}: done, Findings remain`, state: 'done' }
    case 'failed':
      return { label: `${name}: could not finish`, state: 'done' }
  }
}

/** Drafting is shared: every Variant waits on one draft from the model. */
export function draftTask(run: RunView): { label: string; state: TaskState } {
  const drafting = run.variants.every((variant) => variant.status === 'drafting')
  const label =
    run.claimsMode === 'approved_claims'
      ? 'Draft Variants from the Approved Claims'
      : 'Draft Variants with non-claim copy only'
  if (!drafting) return { label, state: 'done' }
  return { label, state: run.state.status === 'queued' ? 'pending' : 'active' }
}
