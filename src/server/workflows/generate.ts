import { after } from 'next/server'

import { runVariantGeneration } from '../services/studio'

/**
 * Variant generation (#17). Runs after the response, like the full Check (#5), so the Marketer can leave the
 * Studio: the run and each Variant's status (drafting → checking round N of 3 → done) are stored and the
 * Studio re-reads them.
 *
 * `runVariantGeneration` moves the run from queued to running before it starts, so a repeated step does
 * nothing. An interrupted run stays queued or running; after VARIANT_RUN_STALL_MS the Studio offers a new run.
 */

const SYSTEM = { kind: 'system', workflow: 'generate_variants' } as const

export function enqueueVariantGeneration(runId: string): void {
  after(() => runVariantGeneration(SYSTEM, { runId }))
}
