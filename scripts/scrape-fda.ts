/**
 * Manual FDA scraper run: `pnpm scrape:fda [--source=warning|untitled|all] [--limit=20] [--since=YYYY-MM-DD]`.
 * `pnpm scrape:fda --link` only links stored Precedents to Rules seeded since. Needs MINIMAX_API_KEY in the
 * environment for extraction; never prints it.
 */
import { parseArgs } from 'node:util'

import { migrateDatabase } from '../src/server/db/migrate'
import type { SystemActor } from '../src/server/domain/roles'
import {
  linkPrecedents,
  scrapeFdaLetters,
  type IngestReport,
  type LetterOutcome,
} from '../src/server/services/precedents'

const SOURCES = {
  warning: ['fda_warning_letters'],
  untitled: ['opdp_untitled_letters'],
  all: ['fda_warning_letters', 'opdp_untitled_letters'],
} as const

const actor: SystemActor = { kind: 'system', workflow: 'scrape-fda-script' }

async function main() {
  const { values } = parseArgs({
    options: {
      source: { type: 'string', default: 'all' },
      limit: { type: 'string', default: '20' },
      since: { type: 'string' },
      link: { type: 'boolean', default: false },
    },
  })
  await migrateDatabase()
  if (values.link) {
    const linked = await linkPrecedents(actor)
    console.log(linked.ok ? `Linked ${linked.value.linked} Precedents to Rules.` : `Failed: ${linked.reason}`)
    return
  }
  const sources = SOURCES[values.source as keyof typeof SOURCES]
  if (!sources) throw new Error(`--source must be one of ${Object.keys(SOURCES).join(', ')}`)
  let failedSources = 0
  for (const source of sources) {
    const result = await scrapeFdaLetters(actor, { source, limit: values.limit, since: values.since })
    if (!result.ok) {
      failedSources += 1
      console.log(`\n${source}: FAILED (${result.reason}); continuing with the next source.`)
      continue
    }
    printReport(result.value)
  }
  process.exitCode = failedSources === sources.length ? 1 : 0
}

function printReport(report: IngestReport) {
  console.log(`\n${report.source}: listed ${report.listed}, read ${report.letters.length}`)
  const counts = new Map<LetterOutcome['status'], number>()
  for (const letter of report.letters) {
    counts.set(letter.outcome.status, (counts.get(letter.outcome.status) ?? 0) + 1)
    console.log(`  ${describe(letter.outcome).padEnd(40)} ${letter.label}`)
  }
  const precedents = report.letters.reduce(
    (total, letter) => total + (letter.outcome.status === 'extracted' ? letter.outcome.precedents : 0),
    0,
  )
  console.log(
    `  totals: ${[...counts].map(([status, count]) => `${status}=${count}`).join(' ')} precedents=${precedents}`,
  )
}

function describe(outcome: LetterOutcome): string {
  switch (outcome.status) {
    case 'extracted':
      return `extracted ${outcome.precedents} precedents (${outcome.droppedQuotes} non-verbatim dropped)`
    case 'extraction_failed':
      return `extraction_failed (${outcome.reason})`
    case 'duplicate':
    case 'fetch_failed':
    case 'parse_failed':
    case 'no_extractable_text':
      return outcome.status
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Scraper failed')
  process.exitCode = 1
})
