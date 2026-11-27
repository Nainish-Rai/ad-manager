/**
 * The daily regulatory ingest, awaited: `pnpm ingest:regulatory`. Reads every source (Federal Register, FDA and
 * FTC RSS, FDA letters), summarizes and clusters what is new, and prints each source's outcome. Needs
 * MINIMAX_API_KEY in the environment for summaries and letter extraction; never prints it.
 *
 * Local cron (07:15 every day):
 *   15 7 * * * cd /path/to/ad-manager && set -a && . ~/.config/ad-manager/secrets.env && set +a && pnpm -s ingest:regulatory >> data/ingest.log 2>&1
 */
import { migrateDatabase } from '../src/server/db/migrate'
import type { SystemActor } from '../src/server/domain/roles'
import { runRegulatoryIngest } from '../src/server/services/radar'

const actor: SystemActor = { kind: 'system', workflow: 'ingest-regulatory-script' }

async function main() {
  await migrateDatabase()
  const result = await runRegulatoryIngest(actor, { trigger: 'script' })
  if (!result.ok) {
    console.log(`Ingest did not start: ${result.reason}`)
    process.exitCode = 1
    return
  }
  let failed = 0
  for (const feed of result.value.feeds) {
    const outcome = feed.outcome
    if (outcome.status === 'failed') {
      failed += 1
      console.log(`${feed.feed.padEnd(38)} FAILED (${outcome.reason})`)
      continue
    }
    console.log(
      `${feed.feed.padEnd(38)} ${outcome.notModified ? 'not modified' : `listed ${outcome.listed}, new ${outcome.added}, duplicates ${outcome.duplicates}, unreadable ${outcome.failed}`}`,
    )
  }
  console.log(`summarized ${result.value.summarized}, clustered ${result.value.clustered}`)
  process.exitCode = failed === result.value.feeds.length ? 1 : 0
}

main().then(
  () => process.exit(),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  },
)
