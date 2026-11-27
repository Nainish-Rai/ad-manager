import { and, desc, eq, inArray, isNotNull, notExists, sql } from 'drizzle-orm'
import { z } from 'zod'

import { generateStructured, type AiReason } from '../ai'
import type { Authority } from '../compliance'
import { db } from '../db/client'
import {
  AUTHORITIES,
  regulatoryUpdates,
  ruleChangeDrafts,
  ruleChanges,
  rulePacks,
  rules,
  type RULE_CHANGE_DRAFT_FAILURES,
} from '../db/schema'
import { err, ok, type Result } from '../domain/result'
import { SEVERITIES, type Layer } from '../domain/verdict'
import { ensureSeedRulePacks } from './index'
import {
  DRAFTED_PATTERN_CONFIDENCE,
  kindOf,
  phrasePattern,
  type PRECEDENT_KINDS,
  type RuleChangeProposal,
} from './proposals'

/**
 * AI drafting of Rule changes from a Regulatory Update (#18): new Rules, changed wording or patterns, and
 * Precedents linked to existing Rules. Drafts land in `rule_changes` as pending; nothing changes a Rule Pack
 * until our operator approves one. Each update's latest attempt is recorded in `rule_change_drafts`.
 */

export type DraftFailure = (typeof RULE_CHANGE_DRAFT_FAILURES)[number]
export type DraftReason = DraftFailure | 'draft_in_progress' | 'not_found'

/** After ingest, newest first; older updates are drafted on later runs or by hand. */
const MAX_DRAFTS_PER_RUN = 10
const MAX_CHANGES_PER_UPDATE = 4
const MAX_INPUT_CHARS = 8_000
/** A "drafting" attempt older than this died with its server; drafting again is allowed. */
const DRAFT_STALL_MS = 10 * 60_000
const RUN_ENDING_REASONS: readonly DraftFailure[] = ['ai_not_configured', 'ai_auth_failed']
const DRAFTABLE_STATES = ['extracted', 'drafted_rule_change'] as const

const LAYER_OF: Record<Authority, Layer> = {
  fda: 'regulatory',
  ftc: 'regulatory',
  meta: 'platform',
  google: 'platform',
}

const PRECEDENT_KIND_OF: Partial<
  Record<(typeof regulatoryUpdates.$inferSelect)['source'], (typeof PRECEDENT_KINDS)[number]>
> = {
  fda_warning_letters: 'warning_letter',
  opdp_untitled_letters: 'untitled_letter',
  ftc_rss: 'ftc_action',
}

// MiniMax rejects nullable fields in output schemas, so "not applicable" is an empty string or list.
const draftedChanges = z.object({
  changes: z.array(
    z.object({
      action: z.enum(['add_rule', 'change_wording', 'link_precedent']),
      authority: z.enum(AUTHORITIES),
      ruleCode: z.string(),
      title: z.string(),
      severity: z.enum(SEVERITIES),
      sourceText: z.string(),
      patterns: z.array(z.string()),
      judgeGuidance: z.string(),
      quotedText: z.string(),
      rationale: z.string(),
    }),
  ),
})
type DraftedChange = z.infer<typeof draftedChanges>['changes'][number]

const SYSTEM = `You maintain the Rule Packs a healthcare advertising compliance checker uses (FDA, FTC, Meta, Google). Given one regulatory publication and the current Rules, propose the smallest set of Rule changes it justifies. Propose nothing when the publication does not bear on advertising wording.

Each change:
- action: "add_rule" for a requirement no current Rule covers; "change_wording" to add patterns or sharpen the title, source text or judge guidance of an existing Rule; "link_precedent" when the publication cites ad wording an existing Rule already targets.
- authority: whose Rule Pack it belongs to.
- ruleCode: the existing Rule's code for change_wording and link_precedent; a new UPPER-KEBAB code starting with the authority (for example FDA-IMPLIED-ENDORSEMENT) for add_rule.
- title: one line naming the requirement (empty for link_precedent).
- severity: S1 blocker, S2 high, S3 medium, S4 info.
- sourceText: the requirement in one or two sentences, citing the publication (empty for link_precedent).
- patterns: two-to-six-word ad phrases the Rule should flag, copied from the publication where quoted. Empty for link_precedent.
- judgeGuidance: what an LLM reviewer should look for beyond the patterns (empty when not useful).
- quotedText: the ad wording the publication quotes, for link_precedent (empty otherwise).
- rationale: one sentence on why the publication justifies the change.

At most ${MAX_CHANGES_PER_UPDATE} changes.`

/** Drafts Rule changes for one update, replacing its earlier pending drafts. A repeat while drafting is refused. */
export async function draftRuleChangesFromUpdate(
  regulatoryUpdateId: string,
  requestedById: string | null,
): Promise<Result<{ drafted: number }, DraftReason>> {
  const [update] = await db
    .select()
    .from(regulatoryUpdates)
    .where(eq(regulatoryUpdates.id, regulatoryUpdateId))
  if (!update) return err('not_found')
  const claimed = await claimDraft(update.id, requestedById)
  if (!claimed) return err('draft_in_progress')
  const outcome = await draftUpdate(update)
  await finishDraft(update.id, outcome)
  return outcome.ok ? ok({ drafted: outcome.value.length }) : outcome
}

/** After an ingest run: drafts updates that were summarized and never drafted. Never throws. */
export async function draftPendingRuleChanges(): Promise<{ drafted: number; failed: number }> {
  const report = { drafted: 0, failed: 0 }
  const pending = await db
    .select({ id: regulatoryUpdates.id })
    .from(regulatoryUpdates)
    .where(
      and(
        eq(regulatoryUpdates.state, 'extracted'),
        isNotNull(regulatoryUpdates.keyPhrases),
        sql`json_array_length(${regulatoryUpdates.keyPhrases}) > 0`,
        notExists(
          db
            .select({ id: ruleChangeDrafts.id })
            .from(ruleChangeDrafts)
            .where(eq(ruleChangeDrafts.regulatoryUpdateId, regulatoryUpdates.id)),
        ),
      ),
    )
    .orderBy(desc(regulatoryUpdates.publishedAt))
    .limit(MAX_DRAFTS_PER_RUN)
  for (const update of pending) {
    const result = await draftRuleChangesFromUpdate(update.id, null)
    if (result.ok) {
      report.drafted += result.value.drafted
      continue
    }
    report.failed += 1
    if ((RUN_ENDING_REASONS as readonly string[]).includes(result.reason)) break
  }
  return report
}

type UpdateRow = typeof regulatoryUpdates.$inferSelect
type ProposedChange = { rulePackId: string; proposal: RuleChangeProposal }

async function draftUpdate(update: UpdateRow): Promise<Result<ProposedChange[], DraftFailure>> {
  const text = (update.rawText ?? update.summary ?? '').trim()
  if (!text) return err('no_text')
  const context = await getDraftingContext()
  const result = await generateStructured('extraction', draftedChanges, {
    system: SYSTEM,
    prompt: promptFor(update, text, context),
  })
  if (!result.ok) return err(result.reason satisfies AiReason)
  const proposed = result.value.changes
    .slice(0, MAX_CHANGES_PER_UPDATE)
    .flatMap((change) => proposalFor(change, update, context))
  await saveProposals(update.id, proposed)
  return ok(proposed)
}

type DraftingContext = {
  packs: Map<Authority, { id: string; version: number }>
  rules: { authority: Authority; code: string; title: string }[]
}

async function getDraftingContext(): Promise<DraftingContext> {
  await ensureSeedRulePacks()
  const rows = await db
    .select({
      packId: rulePacks.id,
      authority: rulePacks.authority,
      version: rulePacks.version,
      code: rules.code,
      title: rules.title,
    })
    .from(rulePacks)
    .leftJoin(rules, eq(rules.rulePackId, rulePacks.id))
    .where(eq(rulePacks.active, true))
  const packs = new Map<Authority, { id: string; version: number }>()
  for (const row of rows) {
    const known = packs.get(row.authority)
    if (!known || known.version < row.version)
      packs.set(row.authority, { id: row.packId, version: row.version })
  }
  return {
    packs,
    rules: rows.flatMap((row) =>
      row.code && row.title && packs.get(row.authority)?.id === row.packId
        ? [{ authority: row.authority, code: row.code, title: row.title }]
        : [],
    ),
  }
}

function promptFor(update: UpdateRow, text: string, context: DraftingContext): string {
  const current = context.rules.map((rule) => `- ${rule.code} (${rule.authority}): ${rule.title}`).join('\n')
  return [
    `Publication: ${update.title}`,
    `Source: ${update.source}, published ${isoDate(update.publishedAt)}, ${update.url}`,
    update.keyPhrases?.length ? `Wording it cites: ${update.keyPhrases.join('; ')}` : '',
    '',
    text.slice(0, MAX_INPUT_CHARS),
    '',
    'Current Rules:',
    current || '(none)',
  ].join('\n')
}

/** Turns one drafted change into a stored proposal, dropping changes that name a Rule or pack we lack. */
function proposalFor(change: DraftedChange, update: UpdateRow, context: DraftingContext): ProposedChange[] {
  const pack = context.packs.get(change.authority)
  if (!pack) return []
  const code = change.ruleCode.trim().toUpperCase()
  const exists = context.rules.some((rule) => rule.authority === change.authority && rule.code === code)
  const patterns = cleanPatterns(change.patterns)
  const rationale = change.rationale.trim() || undefined
  switch (change.action) {
    case 'add_rule': {
      const newCode = exists ? undefined : toRuleCode(code, change.authority)
      if (!newCode || !change.title.trim() || !change.sourceText.trim() || patterns.length === 0) return []
      return [
        {
          rulePackId: pack.id,
          proposal: {
            action: 'add_rule',
            code: newCode,
            layer: LAYER_OF[change.authority],
            title: change.title.trim(),
            defaultSeverity: change.severity,
            sourceText: change.sourceText.trim(),
            sourceUrl: update.url,
            effectiveDate: isoDate(update.publishedAt),
            data: { lexicon: patterns, judgeGuidance: change.judgeGuidance.trim() || undefined },
            rationale,
          },
        },
      ]
    }
    case 'change_wording': {
      if (!exists) return []
      const title = change.title.trim() || undefined
      const sourceText = change.sourceText.trim() || undefined
      const judgeGuidance = change.judgeGuidance.trim() || undefined
      if (patterns.length === 0 && !title && !sourceText && !judgeGuidance) return []
      return [
        {
          rulePackId: pack.id,
          proposal: {
            action: 'change_wording',
            ruleCode: code,
            title,
            sourceText,
            addPatterns: patterns,
            removePatterns: [],
            judgeGuidance,
            rationale,
          },
        },
      ]
    }
    case 'link_precedent': {
      const kind = PRECEDENT_KIND_OF[update.source]
      const quotedText = change.quotedText.trim()
      if (!exists || !kind || !quotedText) return []
      return [
        {
          rulePackId: pack.id,
          proposal: {
            action: 'link_precedent',
            ruleCode: code,
            precedent: {
              kind,
              company: update.subjects?.[0] ?? update.title,
              issuedOn: isoDate(update.publishedAt),
              url: update.url,
              quotedText,
            },
            rationale,
          },
        },
      ]
    }
  }
}

function cleanPatterns(phrases: string[]): { pattern: string; confidence: number }[] {
  const unique = [...new Set(phrases.map((phrase) => phrase.trim().toLowerCase()).filter(Boolean))]
  return unique.map((phrase) => ({ pattern: phrasePattern(phrase), confidence: DRAFTED_PATTERN_CONFIDENCE }))
}

function toRuleCode(code: string, authority: Authority): string | undefined {
  const cleaned = code.replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (!cleaned) return undefined
  const prefix = `${authority.toUpperCase()}-`
  return cleaned.startsWith(prefix) ? cleaned : `${prefix}${cleaned}`
}

/** Replaces the update's still-pending drafts, so drafting again never piles up duplicates. */
async function saveProposals(regulatoryUpdateId: string, proposed: ProposedChange[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(ruleChanges)
      .where(and(eq(ruleChanges.regulatoryUpdateId, regulatoryUpdateId), eq(ruleChanges.state, 'pending')))
    if (proposed.length === 0) return
    await tx.insert(ruleChanges).values(
      proposed.map((change) => ({
        regulatoryUpdateId,
        rulePackId: change.rulePackId,
        kind: kindOf(change.proposal),
        proposal: change.proposal as Record<string, unknown>,
      })),
    )
    await tx
      .update(regulatoryUpdates)
      .set({ state: 'drafted_rule_change' })
      .where(
        and(
          eq(regulatoryUpdates.id, regulatoryUpdateId),
          inArray(regulatoryUpdates.state, [...DRAFTABLE_STATES]),
        ),
      )
  })
}

/** Marks the update as drafting, unless a live attempt already holds it. */
async function claimDraft(regulatoryUpdateId: string, requestedById: string | null): Promise<boolean> {
  const now = new Date()
  const [existing] = await db
    .select({ state: ruleChangeDrafts.state, startedAt: ruleChangeDrafts.startedAt })
    .from(ruleChangeDrafts)
    .where(eq(ruleChangeDrafts.regulatoryUpdateId, regulatoryUpdateId))
  if (existing?.state === 'drafting' && now.getTime() - existing.startedAt.getTime() < DRAFT_STALL_MS)
    return false
  const values = {
    state: 'drafting' as const,
    failure: null,
    drafted: 0,
    requestedById,
    startedAt: now,
    finishedAt: null,
  }
  await db
    .insert(ruleChangeDrafts)
    .values({ regulatoryUpdateId, ...values })
    .onConflictDoUpdate({ target: ruleChangeDrafts.regulatoryUpdateId, set: values })
  return true
}

async function finishDraft(
  regulatoryUpdateId: string,
  outcome: Result<ProposedChange[], DraftFailure>,
): Promise<void> {
  const finishedAt = new Date()
  await db
    .update(ruleChangeDrafts)
    .set(
      outcome.ok
        ? {
            state: outcome.value.length > 0 ? 'drafted' : 'no_changes',
            drafted: outcome.value.length,
            finishedAt,
          }
        : { state: 'failed', failure: outcome.reason, finishedAt },
    )
    .where(eq(ruleChangeDrafts.regulatoryUpdateId, regulatoryUpdateId))
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}
