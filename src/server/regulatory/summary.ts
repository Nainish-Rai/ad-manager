import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'

import { generateStructured, type AiReason } from '../ai'
import { db } from '../db/client'
import { regulatoryUpdates } from '../db/schema'

/**
 * The AI summary of each Regulatory Update: one plain sentence, the Ad wording it targets (matched against
 * Organizations' Ads) and the companies and products it names (used to cluster sources). FDA letters keep
 * the summary their extraction wrote; they only gain wording and subjects.
 */

/** Newest first; older pending updates are summarized on later runs. */
const MAX_SUMMARIES_PER_RUN = 40
const SUMMARY_CONCURRENCY = 3
const MAX_INPUT_CHARS = 8_000
/** These mean every later call fails the same way, so the run stops asking. */
const RUN_ENDING_REASONS: readonly AiReason[] = ['ai_not_configured', 'ai_auth_failed']
const LETTER_SOURCES = ['fda_warning_letters', 'opdp_untitled_letters'] as const
const SUMMARIZED_STATES = ['fetched', 'extracted'] as const

// MiniMax rejects nullable fields in output schemas, so "none" is an empty list.
const updateSummary = z.object({
  summary: z.string().min(1),
  keyPhrases: z.array(z.string()),
  subjects: z.array(z.string()),
})

const SYSTEM = `You summarize US regulatory publications (FDA, FTC, Federal Register) for healthcare advertising compliance reviewers.

Return:
- summary: one plain sentence a reviewer can scan, saying what changed or what was found and who it affects.
- keyPhrases: advertising or marketing wording the publication cites, warns about or restricts, copied verbatim when quoted (for example "same active ingredient as Wegovy", "clinically proven", "FDA-approved"). Two to eight words each. Empty when the publication is about something other than advertising claims.
- subjects: companies and products the publication names (for example "Acme Telehealth", "semaglutide"). Never government agencies. Empty when none are named.`

export type SummaryReport = { summarized: number; failed: number }

export async function summarizePendingUpdates(): Promise<SummaryReport> {
  const pending = await db
    .select({
      id: regulatoryUpdates.id,
      source: regulatoryUpdates.source,
      title: regulatoryUpdates.title,
      summary: regulatoryUpdates.summary,
      rawText: regulatoryUpdates.rawText,
    })
    .from(regulatoryUpdates)
    .where(
      and(isNull(regulatoryUpdates.keyPhrases), inArray(regulatoryUpdates.state, [...SUMMARIZED_STATES])),
    )
    .orderBy(desc(regulatoryUpdates.publishedAt))
    .limit(MAX_SUMMARIES_PER_RUN)
  const report: SummaryReport = { summarized: 0, failed: 0 }
  let stopped = false
  let next = 0
  async function worker() {
    while (!stopped && next < pending.length) {
      const update = pending[next++]!
      const outcome = await summarizeUpdate(update)
      if (outcome === 'summarized') report.summarized += 1
      else {
        report.failed += 1
        if (RUN_ENDING_REASONS.includes(outcome)) stopped = true
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SUMMARY_CONCURRENCY, pending.length) }, worker))
  return report
}

type PendingUpdate = {
  id: string
  source: (typeof regulatoryUpdates.$inferSelect)['source']
  title: string
  summary: string | null
  rawText: string | null
}

async function summarizeUpdate(update: PendingUpdate): Promise<'summarized' | AiReason> {
  const result = await generateStructured('summary', updateSummary, {
    system: SYSTEM,
    prompt: `Title: ${update.title}\n\n${(update.rawText ?? update.summary ?? '').slice(0, MAX_INPUT_CHARS)}`,
  })
  // A failed summary leaves the update pending; the next run retries it.
  if (!result.ok) return result.reason
  const fields = {
    keyPhrases: cleanList(result.value.keyPhrases),
    subjects: cleanList(result.value.subjects),
  }
  const isLetter = (LETTER_SOURCES as readonly string[]).includes(update.source)
  await db
    .update(regulatoryUpdates)
    .set(isLetter ? fields : { ...fields, summary: result.value.summary.trim(), state: 'extracted' })
    .where(eq(regulatoryUpdates.id, update.id))
  return 'summarized'
}

function cleanList(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
}
