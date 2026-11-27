import { after } from 'next/server'

import { recheckApprovedAds } from '../services/rules'

/**
 * The re-check of Approved Ads after a Rule Pack bump (#18). Runs after the response, so the operator can
 * leave /admin: the run's progress is persisted per Ad Version and the screen re-reads it.
 *
 * Every step is idempotent per Ad Version and Rule Pack version (`recheck_items`), and the system re-check
 * of a flagged Ad carries its own key, so a resumed run (`resumeRecheck`) only does what is left.
 */

const SYSTEM = { kind: 'system', workflow: 'recheck_approved_ads' } as const

export function enqueueRecheck(recheckRunId: string): void {
  after(() => runRecheckWorkflow(recheckRunId))
}

async function runRecheckWorkflow(recheckRunId: string): Promise<void> {
  try {
    await recheckApprovedAds(SYSTEM, { recheckRunId })
  } catch (error) {
    // The run is already marked failed; the operator can resume it from /admin.
    console.error('[recheck] run failed:', error instanceof Error ? error.message : error)
  }
}
