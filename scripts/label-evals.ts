/**
 * Build and AI pre-label the eval set (#25): `pnpm evals:label` fills the set to 100 violative and 50 compliant
 * examples, pre-labels every pending one and saves the pre-labels to `evals/labeling/prelabels.json`.
 * `pnpm evals:label --export` writes the reviewed set to `evals/labeling/eval-set.json`. Needs MINIMAX_API_KEY in
 * the environment for pre-labeling; never prints it.
 */
import { parseArgs } from 'node:util'

import { migrateDatabase } from '../src/server/db/migrate'
import type { SystemActor } from '../src/server/domain/roles'
import {
  exportEvalSet,
  fillEvalSet,
  prelabelPendingExamples,
  retryFailedPrelabels,
  storeCurrentPrelabels,
} from '../src/server/services/evals'

const actor: SystemActor = { kind: 'system', workflow: 'label-evals-script' }

async function main() {
  const { values } = parseArgs({ options: { export: { type: 'boolean', default: false } } })
  await migrateDatabase()
  if (values.export) {
    const exported = await exportEvalSet(actor)
    console.log(
      exported.ok
        ? `Exported ${exported.value.exported} examples to ${exported.value.file} (owner spot-check: ${exported.value.spotCheck}).`
        : `Nothing exported: ${exported.reason}`,
    )
    return
  }
  const filled = await fillEvalSet(actor)
  if (!filled.ok) {
    console.log(`Could not fill the set: ${filled.reason}`)
    process.exitCode = 1
    return
  }
  console.log(
    `Added ${filled.value.addedViolative} violative and ${filled.value.addedCompliant} compliant examples (${filled.value.reusedPrelabels} reused stored pre-labels).`,
  )
  const retried = await retryFailedPrelabels(actor)
  if (retried.ok && retried.value.retried > 0)
    console.log(`Retrying ${retried.value.retried} failed pre-labels.`)
  const labeled = await prelabelPendingExamples(actor)
  if (labeled.ok)
    console.log(
      `Pre-labeled ${labeled.value.labeled}; ${labeled.value.failed} failed (retry from the Admin screen).`,
    )
  const stored = await storeCurrentPrelabels(actor)
  console.log(`Saved ${stored.stored} pre-labels to evals/labeling/prelabels.json.`)
}

void main()
