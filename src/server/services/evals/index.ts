import { randomInt } from 'node:crypto'
import path from 'node:path'

import { and, asc, desc, eq, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'

import type { AiReason } from '../../ai'
import { db } from '../../db/client'
import { EVAL_LABELS, evalExamples, user, type OWNER_QUEUE_REASONS } from '../../db/schema'
import type { CommonReason } from '../../domain/reasons'
import { err, ok, type Result } from '../../domain/result'
import type { Operator, SystemActor } from '../../domain/roles'
import { LAYERS, LOW_CONFIDENCE_THRESHOLD, SEVERITIES, type Layer, type Severity } from '../../domain/verdict'
import { VIOLATION_TYPES, type ViolationType } from '../../domain/violation-types'
import {
  EXPORT_FILE,
  readStoredPrelabels,
  writeExport,
  writeStoredPrelabels,
  type StoredPrelabel,
} from './files'
import { getLetterQuotes, normalized, pickBalanced, type LetterQuote } from './letter-quotes'
import { prelabelViolative, rewriteCompliant, type PrelabelOutcome } from './prelabel'
import {
  COMPLIANT_TARGET,
  LABELING_FILTERS,
  OWNER_SAMPLE_SHARE,
  VIOLATIVE_TARGET,
  type LabelingFilter,
} from './targets'

export * from './targets'

/**
 * The labeled eval set (#25): 100 violative quotes from FDA letters and 50 compliant rewrites, AI pre-labeled and
 * reviewed by our operators. A random 20% sample, every low-confidence label and every compliant rewrite are
 * queued for the owner; only accepted or fixed examples are exported.
 */

/** Small batches: the model's timeout is 60 s, and four quotes per call with three calls at once often ran past it. */
const VIOLATIVE_BATCH = 2
const REWRITE_BATCH = 2
const PRELABEL_CONCURRENCY = 2
/** A pre-label still `running` after this long was cut off (server restart) and can be retried. */
const PRELABEL_STALE_MS = 10 * 60_000

export type EvalsReason = CommonReason | 'nothing_scraped' | 'not_prelabeled' | 'nothing_to_export'

export type OwnerQueueReason = (typeof OWNER_QUEUE_REASONS)[number]
export type EvalLabelKind = (typeof EVAL_LABELS)[number]

export type EvalLabel =
  | { kind: 'violative'; violationType: ViolationType; severity: Severity; layer: Layer }
  | { kind: 'compliant' }

export type PrelabelView =
  | { status: 'pending' }
  | { status: 'running' }
  | { status: 'interrupted' }
  | { status: 'failed'; reason: AiReason }
  | {
      status: 'labeled'
      label: EvalLabel
      confidence: number
      lowConfidence: boolean
      rationale: string
      model: string
    }

export type ReviewView =
  | { status: 'unreviewed' }
  | {
      status: 'accepted' | 'fixed'
      label: EvalLabel
      reviewer: string
      reviewedAt: Date
      kind: 'individual' | 'bulk'
      note: string
    }
  | { status: 'rejected'; reviewer: string; reviewedAt: Date; note: string }

export type EvalExampleView = {
  id: string
  version: number
  origin: 'letter_quote' | 'compliant_rewrite'
  text: string
  /** The violative quote a compliant rewrite was made from; empty for a letter quote. */
  counterpartText: string
  letter: { url: string; company: string; issuedOn: string; violationTypes: string[] }
  prelabel: PrelabelView
  review: ReviewView
  ownerQueue: OwnerQueueReason | 'not_queued'
}

export type SpotCheckState = 'not_started' | 'in_progress' | 'complete'

export type LabelingProgress = {
  violative: number
  compliant: number
  reviewed: number
  accepted: number
  fixed: number
  rejected: number
  unreviewed: number
  prelabeling: number
  failed: number
  queued: number
  queuedReviewed: number
  spotCheck: SpotCheckState
  /** Examples still missing after rejections, and how many unused letter quotes could fill them. */
  shortfall: { violative: number; compliant: number; quotesLeft: number }
}

export type LabelingBoard =
  | { status: 'nothing_scraped' }
  | { status: 'not_built'; quotesAvailable: number }
  | { status: 'built'; progress: LabelingProgress; items: EvalExampleView[]; total: number }

type EvalExampleRow = typeof evalExamples.$inferSelect
type ExampleWithReviewer = EvalExampleRow & { reviewerName: string | null; reviewerEmail: string | null }

export const getLabelingBoardInput = z.object({ filter: z.enum(LABELING_FILTERS).catch('all') })
export async function getLabelingBoard(
  operator: Operator,
  input: z.input<typeof getLabelingBoardInput>,
): Promise<LabelingBoard> {
  const { filter } = getLabelingBoardInput.parse(input)
  const [quotes, rows] = await Promise.all([getLetterQuotes(), getExamplesWithReviewer()])
  if (rows.length === 0) {
    return quotes.length === 0
      ? { status: 'nothing_scraped' }
      : { status: 'not_built', quotesAvailable: quotes.length }
  }
  const items = exampleViews(rows)
  return {
    status: 'built',
    progress: progressFor(items, quotesLeft(quotes, rows)),
    items: items.filter((item) => matchesFilter(item, filter)),
    total: items.length,
  }
}

export type FillReport = { addedViolative: number; addedCompliant: number; reusedPrelabels: number }

/**
 * Tops the set up to 100 violative and 50 compliant examples that are not rejected, reusing stored pre-labels.
 * New examples without one wait for `prelabelPendingExamples`. Re-running is safe.
 */
export async function fillEvalSet(actor: Operator | SystemActor): Promise<Result<FillReport, EvalsReason>> {
  const quotes = await getLetterQuotes()
  if (quotes.length === 0) return err('nothing_scraped')
  const stored = await readStoredPrelabels()
  const violative = await addViolativeQuotes(quotes, await db.select().from(evalExamples), stored)
  const compliant = await addCompliantCounterparts(await db.select().from(evalExamples), stored)
  await drawOwnerSample()
  return ok({
    addedViolative: violative.added,
    addedCompliant: compliant.added,
    reusedPrelabels: violative.reused + compliant.reused,
  })
}

export type PrelabelReport = { labeled: number; failed: number }

/** Runs the model over every pending example, a few batches at a time, until none are left. */
export async function prelabelPendingExamples(
  actor: Operator | SystemActor,
): Promise<Result<PrelabelReport, EvalsReason>> {
  const report: PrelabelReport = { labeled: 0, failed: 0 }
  for (;;) {
    const batches = [...(await claimViolativeBatches()), ...(await claimRewriteBatches())]
    if (batches.length === 0) return ok(report)
    for (let start = 0; start < batches.length; start += PRELABEL_CONCURRENCY) {
      const outcomes = await Promise.all(
        batches.slice(start, start + PRELABEL_CONCURRENCY).map((run) => run()),
      )
      for (const outcome of outcomes.flat()) report[outcome ? 'labeled' : 'failed'] += 1
    }
  }
}

export const retryPrelabelInput = z.object({ id: z.string() })
/** Puts a failed or cut-off pre-label back in the queue; the caller then runs `prelabelPendingExamples`. */
export async function retryPrelabel(
  operator: Operator,
  input: z.infer<typeof retryPrelabelInput>,
): Promise<Result<{ id: string }, EvalsReason>> {
  const retried = await db
    .update(evalExamples)
    .set({ prelabelState: 'pending', prelabelFailure: null })
    .where(and(eq(evalExamples.id, input.id), retryable()))
    .returning({ id: evalExamples.id })
  return retried.length > 0 ? ok({ id: input.id }) : err('not_found')
}

export async function retryFailedPrelabels(
  actor: Operator | SystemActor,
): Promise<Result<{ retried: number }, EvalsReason>> {
  const retried = await db
    .update(evalExamples)
    .set({ prelabelState: 'pending', prelabelFailure: null })
    .where(retryable())
    .returning({ id: evalExamples.id })
  return ok({ retried: retried.length })
}

export const reviewEvalExampleInput = z.object({
  id: z.string(),
  expectedVersion: z.coerce.number().int(),
  note: z.string().trim().max(500).default(''),
})

/** Accepts the AI label as it is. */
export async function acceptEvalExample(
  operator: Operator,
  input: z.input<typeof reviewEvalExampleInput>,
): Promise<Result<{ id: string }, EvalsReason>> {
  const parsed = reviewEvalExampleInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const row = await getExample(parsed.data.id)
  if (!row) return err('not_found')
  if (row.prelabelState !== 'labeled') return err('not_prelabeled')
  return recordReview(operator, parsed.data, {
    reviewState: 'accepted',
    reviewKind: 'individual',
    label: row.aiLabel,
    violationType: row.aiViolationType,
    severity: row.aiSeverity,
    layer: row.aiLayer,
  })
}

const fixedLabelInput = z.discriminatedUnion('label', [
  z.object({
    label: z.literal('violative'),
    violationType: z.enum(VIOLATION_TYPES),
    severity: z.enum(SEVERITIES),
    layer: z.enum(LAYERS),
  }),
  z.object({ label: z.literal('compliant') }),
])
export const fixEvalExampleInput = reviewEvalExampleInput.and(fixedLabelInput)

/** Replaces the AI label with the reviewer's. Works on a failed pre-label too, as long as there is text. */
export async function fixEvalExample(
  operator: Operator,
  input: z.input<typeof fixEvalExampleInput>,
): Promise<Result<{ id: string }, EvalsReason>> {
  const parsed = fixEvalExampleInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  const row = await getExample(parsed.data.id)
  if (!row) return err('not_found')
  if (row.text.trim() === '') return err('not_prelabeled')
  const fields =
    parsed.data.label === 'violative'
      ? { violationType: parsed.data.violationType, severity: parsed.data.severity, layer: parsed.data.layer }
      : { violationType: '', severity: '', layer: '' }
  return recordReview(operator, parsed.data, {
    reviewState: 'fixed',
    reviewKind: 'individual',
    label: parsed.data.label,
    ...fields,
  })
}

/** Drops the example from the set; `fillEvalSet` can then pull or generate a replacement. */
export async function rejectEvalExample(
  operator: Operator,
  input: z.input<typeof reviewEvalExampleInput>,
): Promise<Result<{ id: string }, EvalsReason>> {
  const parsed = reviewEvalExampleInput.safeParse(input)
  if (!parsed.success) return err('invalid_input')
  return recordReview(operator, parsed.data, {
    reviewState: 'rejected',
    reviewKind: 'individual',
    label: null,
    violationType: '',
    severity: '',
    layer: '',
  })
}

/** Accepts every pre-labeled example nobody queued for the owner, recorded as a bulk acceptance by this operator. */
export async function acceptUnqueuedExamples(
  operator: Operator,
): Promise<Result<{ accepted: number }, EvalsReason>> {
  const accepted = await db
    .update(evalExamples)
    .set({
      reviewState: 'accepted',
      reviewKind: 'bulk',
      label: sql`${evalExamples.aiLabel}`,
      violationType: sql`${evalExamples.aiViolationType}`,
      severity: sql`${evalExamples.aiSeverity}`,
      layer: sql`${evalExamples.aiLayer}`,
      reviewedById: operator.userId,
      reviewedAt: new Date(),
      version: sql`${evalExamples.version} + 1`,
    })
    .where(
      and(
        eq(evalExamples.reviewState, 'unreviewed'),
        eq(evalExamples.prelabelState, 'labeled'),
        isNull(evalExamples.ownerQueueReason),
      ),
    )
    .returning({ id: evalExamples.id })
  return ok({ accepted: accepted.length })
}

export type ExportReport = { exported: number; file: string; spotCheck: SpotCheckState }

/** Writes the accepted and fixed examples, with who reviewed each and when, to `evals/labeling/eval-set.json`. */
export async function exportEvalSet(
  actor: Operator | SystemActor,
): Promise<Result<ExportReport, EvalsReason>> {
  const rows = await getExamplesWithReviewer()
  const reviewed = rows.filter((row) => row.reviewState === 'accepted' || row.reviewState === 'fixed')
  if (reviewed.length === 0) return err('nothing_to_export')
  const progress = progressFor(exampleViews(rows), 0)
  const byId = new Map(rows.map((row) => [row.id, row]))
  await writeExport({
    exportedAt: new Date().toISOString(),
    exportedBy: 'kind' in actor ? `system:${actor.workflow}` : actor.email,
    counts: {
      violative: reviewed.filter((row) => row.label === 'violative').length,
      compliant: reviewed.filter((row) => row.label === 'compliant').length,
    },
    ownerSpotCheck: { queued: progress.queued, reviewed: progress.queuedReviewed, state: progress.spotCheck },
    examples: reviewed.map((row) => exportedExample(row, byId)),
  })
  return ok({
    exported: reviewed.length,
    file: path.relative(process.cwd(), EXPORT_FILE),
    spotCheck: progress.spotCheck,
  })
}

/** Saves every pre-label to `evals/labeling/prelabels.json` so a fresh database reuses them (script only). */
export async function storeCurrentPrelabels(actor: SystemActor): Promise<{ stored: number }> {
  const rows = await db.select().from(evalExamples).where(eq(evalExamples.prelabelState, 'labeled'))
  const dedupeKeys = new Map(rows.map((row) => [row.id, row.dedupeKey]))
  const examples: StoredPrelabel[] = rows.map((row) => ({
    dedupeKey: row.dedupeKey,
    origin: row.origin,
    counterpartOf: row.counterpartOfId ? (dedupeKeys.get(row.counterpartOfId) ?? '') : '',
    text: row.text,
    aiLabel: row.aiLabel,
    aiViolationType: row.aiViolationType,
    aiSeverity: row.aiSeverity,
    aiLayer: row.aiLayer,
    aiConfidence: row.aiConfidence,
    aiRationale: row.aiRationale,
    aiModel: row.aiModel,
  }))
  await writeStoredPrelabels(examples)
  return { stored: examples.length }
}

async function addViolativeQuotes(
  quotes: readonly LetterQuote[],
  rows: readonly EvalExampleRow[],
  stored: ReadonlyMap<string, StoredPrelabel>,
): Promise<{ added: number; reused: number }> {
  const quoteRows = rows.filter((row) => row.origin === 'letter_quote')
  const need = VIOLATIVE_TARGET - quoteRows.filter((row) => row.reviewState !== 'rejected').length
  if (need <= 0) return { added: 0, reused: 0 }
  const taken = new Set(quoteRows.map((row) => normalized(row.text)))
  const picked = pickBalanced(quotes, need, taken)
  if (picked.length === 0) return { added: 0, reused: 0 }
  let reused = 0
  const values = picked.map((quote) => {
    const prelabel = validStoredPrelabel(stored.get(quote.dedupeKey), 'violative')
    if (prelabel) reused += 1
    return {
      dedupeKey: quote.dedupeKey,
      origin: 'letter_quote' as const,
      text: quote.text,
      letterDedupeKey: quote.letterDedupeKey,
      letterUrl: quote.letterUrl,
      letterCompany: quote.letterCompany,
      letterIssuedOn: quote.letterIssuedOn,
      letterViolationTypes: quote.violationTypes,
      aiLabel: 'violative' as const,
      ...(prelabel ? prelabelFields(prelabel) : {}),
      ownerQueueReason:
        prelabel && prelabel.aiConfidence < LOW_CONFIDENCE_THRESHOLD ? ('low_confidence' as const) : null,
    }
  })
  const inserted = await db
    .insert(evalExamples)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: evalExamples.id })
  return { added: inserted.length, reused }
}

async function addCompliantCounterparts(
  rows: readonly EvalExampleRow[],
  stored: ReadonlyMap<string, StoredPrelabel>,
): Promise<{ added: number; reused: number }> {
  const rewrites = rows.filter((row) => row.origin === 'compliant_rewrite')
  const need = COMPLIANT_TARGET - rewrites.filter((row) => row.reviewState !== 'rejected').length
  if (need <= 0) return { added: 0, reused: 0 }
  const rewritten = new Set(rewrites.map((row) => row.counterpartOfId))
  const sources = rows
    .filter(
      (row) => row.origin === 'letter_quote' && row.reviewState !== 'rejected' && !rewritten.has(row.id),
    )
    .map((row) => ({ row, text: row.text, violationTypes: row.letterViolationTypes }))
  const withStored = sources.filter((source) => stored.has(rewriteDedupeKey(source.row)))
  const picked = [
    ...withStored.slice(0, need),
    ...pickBalanced(
      sources.filter((source) => !withStored.includes(source)),
      Math.max(0, need - withStored.length),
      new Set(),
    ),
  ]
  if (picked.length === 0) return { added: 0, reused: 0 }
  let reused = 0
  const values = picked.map(({ row }) => {
    const prelabel = validStoredPrelabel(stored.get(rewriteDedupeKey(row)), 'compliant')
    if (prelabel) reused += 1
    return {
      dedupeKey: rewriteDedupeKey(row),
      origin: 'compliant_rewrite' as const,
      text: prelabel?.text ?? '',
      counterpartOfId: row.id,
      letterDedupeKey: row.letterDedupeKey,
      letterUrl: row.letterUrl,
      letterCompany: row.letterCompany,
      letterIssuedOn: row.letterIssuedOn,
      letterViolationTypes: row.letterViolationTypes,
      aiLabel: 'compliant' as const,
      ...(prelabel ? prelabelFields(prelabel) : {}),
      ownerQueueReason: 'compliant_counterpart' as const,
    }
  })
  const inserted = await db
    .insert(evalExamples)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: evalExamples.id })
  return { added: inserted.length, reused }
}

function rewriteDedupeKey(source: Pick<EvalExampleRow, 'dedupeKey'>): string {
  return `compliant_rewrite:${source.dedupeKey}`
}

/** A stored pre-label is reused only when its fields still parse; anything else is labeled again. */
function validStoredPrelabel(
  prelabel: StoredPrelabel | undefined,
  kind: EvalLabelKind,
): StoredPrelabel | undefined {
  if (!prelabel || prelabel.aiLabel !== kind || prelabel.text.trim() === '') return undefined
  if (kind === 'compliant') return prelabel
  const valid =
    (VIOLATION_TYPES as readonly string[]).includes(prelabel.aiViolationType) &&
    (SEVERITIES as readonly string[]).includes(prelabel.aiSeverity) &&
    (LAYERS as readonly string[]).includes(prelabel.aiLayer)
  return valid ? prelabel : undefined
}

function prelabelFields(prelabel: StoredPrelabel) {
  return {
    prelabelState: 'labeled' as const,
    aiViolationType: prelabel.aiViolationType,
    aiSeverity: prelabel.aiSeverity,
    aiLayer: prelabel.aiLayer,
    aiConfidence: prelabel.aiConfidence,
    aiRationale: prelabel.aiRationale,
    aiModel: prelabel.aiModel,
  }
}

/** Keeps a random sample of at least 20% of the active set queued for the owner, on top of the other reasons. */
async function drawOwnerSample(): Promise<void> {
  const active = await db
    .select({ id: evalExamples.id, ownerQueueReason: evalExamples.ownerQueueReason })
    .from(evalExamples)
    .where(ne(evalExamples.reviewState, 'rejected'))
  const sampled = active.filter((row) => row.ownerQueueReason === 'random_sample').length
  const need = Math.ceil(active.length * OWNER_SAMPLE_SHARE) - sampled
  if (need <= 0) return
  const candidates = active.filter((row) => row.ownerQueueReason === null).map((row) => row.id)
  const drawn = shuffled(candidates).slice(0, need)
  if (drawn.length === 0) return
  await db
    .update(evalExamples)
    .set({ ownerQueueReason: 'random_sample' })
    .where(inArray(evalExamples.id, drawn))
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    const item = copy[index] as T
    copy[index] = copy[other] as T
    copy[other] = item
  }
  return copy
}

/** Claims pending violative examples (pending → running) so two runs never label the same one. */
async function claimViolativeBatches(): Promise<(() => Promise<boolean[]>)[]> {
  const claimed = await claimPending('letter_quote', VIOLATIVE_BATCH * PRELABEL_CONCURRENCY)
  return chunks(claimed, VIOLATIVE_BATCH).map((batch) => async () => {
    const outcomes = await prelabelViolative(batch)
    return Promise.all(
      outcomes.map((outcome) =>
        applyOutcome(outcome, batch, (label, row) => ({
          aiViolationType: label.violationType,
          aiSeverity: label.severity,
          aiLayer: label.layer,
          aiConfidence: label.confidence,
          aiRationale: label.rationale,
          aiModel: label.model,
          ownerQueueReason:
            row.ownerQueueReason ?? (label.confidence < LOW_CONFIDENCE_THRESHOLD ? 'low_confidence' : null),
        })),
      ),
    )
  })
}

async function claimRewriteBatches(): Promise<(() => Promise<boolean[]>)[]> {
  const claimed = await claimPending('compliant_rewrite', REWRITE_BATCH * PRELABEL_CONCURRENCY)
  const sourceIds = claimed.flatMap((row) => (row.counterpartOfId ? [row.counterpartOfId] : []))
  const sources =
    sourceIds.length === 0
      ? []
      : await db
          .select({ id: evalExamples.id, text: evalExamples.text })
          .from(evalExamples)
          .where(inArray(evalExamples.id, sourceIds))
  const withSource = claimed.map((row) => ({
    ...row,
    sourceText: sources.find((source) => source.id === row.counterpartOfId)?.text ?? '',
  }))
  return chunks(withSource, REWRITE_BATCH).map((batch) => async () => {
    const outcomes = await rewriteCompliant(batch.map((row) => ({ id: row.id, text: row.sourceText })))
    return Promise.all(
      outcomes.map((outcome) =>
        applyOutcome(outcome, batch, (rewrite) => ({
          text: rewrite.text,
          aiConfidence: rewrite.confidence,
          aiRationale: rewrite.rationale,
          aiModel: rewrite.model,
        })),
      ),
    )
  })
}

async function claimPending(origin: EvalExampleRow['origin'], limit: number): Promise<EvalExampleRow[]> {
  const pending = await db
    .select({ id: evalExamples.id })
    .from(evalExamples)
    .where(and(eq(evalExamples.origin, origin), eq(evalExamples.prelabelState, 'pending')))
    .orderBy(asc(evalExamples.createdAt))
    .limit(limit)
  if (pending.length === 0) return []
  return db
    .update(evalExamples)
    .set({ prelabelState: 'running' })
    .where(
      and(
        inArray(
          evalExamples.id,
          pending.map((row) => row.id),
        ),
        eq(evalExamples.prelabelState, 'pending'),
      ),
    )
    .returning()
}

/** Stores one example's pre-label or its failure; true when it was labeled. */
async function applyOutcome<T, R extends EvalExampleRow>(
  outcome: PrelabelOutcome<T>,
  batch: readonly R[],
  fieldsFor: (value: T, row: R) => Partial<typeof evalExamples.$inferInsert>,
): Promise<boolean> {
  const row = batch.find((candidate) => candidate.id === outcome.id)
  if (!row) return false
  const values = outcome.result.ok
    ? { ...fieldsFor(outcome.result.value, row), prelabelState: 'labeled' as const, prelabelFailure: null }
    : { prelabelState: 'failed' as const, prelabelFailure: outcome.result.reason }
  await db.update(evalExamples).set(values).where(eq(evalExamples.id, row.id))
  return outcome.result.ok
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let start = 0; start < items.length; start += size) result.push(items.slice(start, start + size))
  return result
}

function retryable() {
  return or(
    eq(evalExamples.prelabelState, 'failed'),
    and(
      eq(evalExamples.prelabelState, 'running'),
      lt(evalExamples.updatedAt, new Date(Date.now() - PRELABEL_STALE_MS)),
    ),
  )
}

async function getExample(id: string): Promise<EvalExampleRow | undefined> {
  const rows = await db.select().from(evalExamples).where(eq(evalExamples.id, id))
  return rows[0]
}

async function recordReview(
  operator: Operator,
  input: { id: string; expectedVersion: number; note: string },
  values: Pick<
    typeof evalExamples.$inferInsert,
    'reviewState' | 'reviewKind' | 'label' | 'violationType' | 'severity' | 'layer'
  >,
): Promise<Result<{ id: string }, EvalsReason>> {
  const updated = await db
    .update(evalExamples)
    .set({
      ...values,
      reviewNote: input.note,
      reviewedById: operator.userId,
      reviewedAt: new Date(),
      version: sql`${evalExamples.version} + 1`,
    })
    .where(and(eq(evalExamples.id, input.id), eq(evalExamples.version, input.expectedVersion)))
    .returning({ id: evalExamples.id })
  if (updated.length > 0) return ok({ id: input.id })
  return err((await getExample(input.id)) ? 'stale_version' : 'not_found')
}

async function getExamplesWithReviewer(): Promise<ExampleWithReviewer[]> {
  const rows = await db
    .select({ example: evalExamples, reviewerName: user.name, reviewerEmail: user.email })
    .from(evalExamples)
    .leftJoin(user, eq(evalExamples.reviewedById, user.id))
    .orderBy(desc(evalExamples.origin), asc(evalExamples.createdAt), asc(evalExamples.dedupeKey))
  return rows.map((row) => ({
    ...row.example,
    reviewerName: row.reviewerName,
    reviewerEmail: row.reviewerEmail,
  }))
}

function quotesLeft(quotes: readonly LetterQuote[], rows: readonly EvalExampleRow[]): number {
  const taken = new Set(
    rows.filter((row) => row.origin === 'letter_quote').map((row) => normalized(row.text)),
  )
  return quotes.filter((quote) => !taken.has(normalized(quote.text))).length
}

function exampleViews(rows: readonly ExampleWithReviewer[]): EvalExampleView[] {
  const texts = new Map(rows.map((row) => [row.id, row.text]))
  return rows.map((row) =>
    exampleView(row, row.counterpartOfId ? (texts.get(row.counterpartOfId) ?? '') : ''),
  )
}

function exampleView(row: ExampleWithReviewer, counterpartText: string): EvalExampleView {
  return {
    id: row.id,
    version: row.version,
    origin: row.origin,
    text: row.text,
    counterpartText,
    letter: {
      url: row.letterUrl,
      company: row.letterCompany,
      issuedOn: row.letterIssuedOn,
      violationTypes: row.letterViolationTypes,
    },
    prelabel: prelabelView(row),
    review: reviewView(row),
    ownerQueue: row.ownerQueueReason ?? 'not_queued',
  }
}

function prelabelView(row: EvalExampleRow): PrelabelView {
  switch (row.prelabelState) {
    case 'pending':
      return { status: 'pending' }
    case 'running':
      return row.updatedAt.getTime() < Date.now() - PRELABEL_STALE_MS
        ? { status: 'interrupted' }
        : { status: 'running' }
    case 'failed':
      return { status: 'failed', reason: (row.prelabelFailure ?? 'ai_unavailable') as AiReason }
    case 'labeled':
      return {
        status: 'labeled',
        label: labelFor(row.aiLabel, row.aiViolationType, row.aiSeverity, row.aiLayer),
        confidence: row.aiConfidence,
        lowConfidence: row.aiConfidence < LOW_CONFIDENCE_THRESHOLD,
        rationale: row.aiRationale,
        model: row.aiModel,
      }
  }
}

function reviewView(row: ExampleWithReviewer): ReviewView {
  const reviewer = row.reviewerName ?? row.reviewerEmail ?? 'Unknown operator'
  const reviewedAt = row.reviewedAt ?? row.updatedAt
  switch (row.reviewState) {
    case 'unreviewed':
      return { status: 'unreviewed' }
    case 'rejected':
      return { status: 'rejected', reviewer, reviewedAt, note: row.reviewNote }
    case 'accepted':
    case 'fixed':
      return {
        status: row.reviewState,
        label: labelFor(row.label ?? row.aiLabel, row.violationType, row.severity, row.layer),
        reviewer,
        reviewedAt,
        kind: row.reviewKind ?? 'individual',
        note: row.reviewNote,
      }
  }
}

/** Stored label fields as a typed label. Fields that do not parse are a bug: they are validated on the way in. */
function labelFor(kind: EvalLabelKind, violationType: string, severity: string, layer: string): EvalLabel {
  if (kind === 'compliant') return { kind: 'compliant' }
  const parsed = fixedLabelInput.parse({ label: kind, violationType, severity, layer })
  if (parsed.label !== 'violative') throw new Error('Violative label parsed as compliant')
  return {
    kind: 'violative',
    violationType: parsed.violationType,
    severity: parsed.severity,
    layer: parsed.layer,
  }
}

function matchesFilter(item: EvalExampleView, filter: LabelingFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'unreviewed':
      return item.review.status === 'unreviewed'
    case 'queued':
      return item.ownerQueue !== 'not_queued'
    case 'low_confidence':
      return item.prelabel.status === 'labeled' && item.prelabel.lowConfidence
    case 'violative':
      return currentLabelKind(item) === 'violative'
    case 'compliant':
      return currentLabelKind(item) === 'compliant'
    case 'failed':
      return item.prelabel.status === 'failed' || item.prelabel.status === 'interrupted'
    case 'rejected':
      return item.review.status === 'rejected'
  }
}

/** The reviewed label when there is one, otherwise what the AI proposed. */
function currentLabelKind(item: EvalExampleView): EvalLabelKind | 'none' {
  if (item.review.status === 'accepted' || item.review.status === 'fixed') return item.review.label.kind
  if (item.review.status === 'rejected') return 'none'
  return item.origin === 'letter_quote' ? 'violative' : 'compliant'
}

function progressFor(items: readonly EvalExampleView[], quotesLeftCount: number): LabelingProgress {
  const active = items.filter((item) => item.review.status !== 'rejected')
  const queued = items.filter((item) => item.ownerQueue !== 'not_queued')
  const queuedReviewed = queued.filter((item) => item.review.status !== 'unreviewed').length
  const countReview = (status: ReviewView['status']) =>
    items.filter((item) => item.review.status === status).length
  const countPrelabel = (...statuses: PrelabelView['status'][]) =>
    items.filter((item) => statuses.includes(item.prelabel.status)).length
  return {
    violative: active.filter((item) => currentLabelKind(item) === 'violative').length,
    compliant: active.filter((item) => currentLabelKind(item) === 'compliant').length,
    reviewed: items.length - countReview('unreviewed'),
    accepted: countReview('accepted'),
    fixed: countReview('fixed'),
    rejected: countReview('rejected'),
    unreviewed: countReview('unreviewed'),
    prelabeling: countPrelabel('pending', 'running'),
    failed: countPrelabel('failed', 'interrupted'),
    queued: queued.length,
    queuedReviewed,
    spotCheck: spotCheckState(queued.length, queuedReviewed),
    shortfall: {
      violative: Math.max(
        0,
        VIOLATIVE_TARGET - active.filter((item) => item.origin === 'letter_quote').length,
      ),
      compliant: Math.max(
        0,
        COMPLIANT_TARGET - active.filter((item) => item.origin === 'compliant_rewrite').length,
      ),
      quotesLeft: quotesLeftCount,
    },
  }
}

function spotCheckState(queued: number, reviewed: number): SpotCheckState {
  if (queued === 0 || reviewed === 0) return 'not_started'
  return reviewed >= queued ? 'complete' : 'in_progress'
}

function exportedExample(row: ExampleWithReviewer, byId: ReadonlyMap<string, ExampleWithReviewer>) {
  const fixedOrAccepted = labelFor(row.label ?? row.aiLabel, row.violationType, row.severity, row.layer)
  return {
    id: row.dedupeKey,
    text: row.text,
    ...(fixedOrAccepted.kind === 'violative'
      ? {
          label: 'violative' as const,
          violationType: fixedOrAccepted.violationType,
          severity: fixedOrAccepted.severity,
          layer: fixedOrAccepted.layer,
        }
      : { label: 'compliant' as const }),
    origin: row.origin,
    ...(row.counterpartOfId ? { counterpartOf: byId.get(row.counterpartOfId)?.dedupeKey ?? '' } : {}),
    source: {
      letter: row.letterDedupeKey,
      url: row.letterUrl,
      company: row.letterCompany,
      issuedOn: row.letterIssuedOn,
      letterViolationTypes: row.letterViolationTypes,
    },
    aiLabel:
      row.prelabelState === 'labeled'
        ? {
            label: row.aiLabel,
            violationType: row.aiViolationType,
            severity: row.aiSeverity,
            layer: row.aiLayer,
            confidence: row.aiConfidence,
            model: row.aiModel,
          }
        : { label: 'none' as const, prelabelState: row.prelabelState },
    review: {
      state: row.reviewState,
      kind: row.reviewKind ?? 'individual',
      reviewer: { name: row.reviewerName ?? '', email: row.reviewerEmail ?? '' },
      reviewedAt: (row.reviewedAt ?? row.updatedAt).toISOString(),
      queuedForOwner: row.ownerQueueReason ?? 'not_queued',
      note: row.reviewNote,
    },
  }
}
