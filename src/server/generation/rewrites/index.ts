import { z } from 'zod'

import { generateStructured, type AiReason } from '../../ai'
import { check, type CheckInput, type CheckOptions, type EngineFinding } from '../../compliance'
import type { FindingSpan } from '../../compliance/types'
import { err, ok, type Result } from '../../domain/result'
import { SEVERITIES } from '../../domain/verdict'

/**
 * Rewrites for Findings (#12). Asks the model for replacements of one Finding's span, re-checks every
 * candidate with the engine against the same input, and keeps only candidates that clear the Finding without
 * adding one.
 */

/** At most this many Rewrites are offered for one Finding. */
export const MAX_REWRITES = 3
/** Ask for one more than we show, since some candidates fail the re-check. */
export const REWRITE_CANDIDATES_REQUESTED = MAX_REWRITES + 1

export type RewriteFailure = AiReason | 'no_safe_rewrite' | 'not_rewritable'

/** The Finding to rewrite, as the engine reported it. */
export type RewriteTarget = Pick<EngineFinding, 'ruleId' | 'message' | 'citation'> & { span: FindingSpan }

export type RewriteContext = {
  /** The same input and options a Check of the Ad Version uses; candidates are re-checked with them. */
  check: { input: CheckInput; options: CheckOptions }
  /** The character limit of the field the span sits in. */
  fieldLimit: number
}

/** A replacement for the span that the re-check accepted, and the field text it produces. */
export type RewriteCandidate = { text: string; fieldText: string }

export async function suggestRewrites(
  finding: RewriteTarget,
  context: RewriteContext,
): Promise<Result<{ rewrites: readonly RewriteCandidate[] }, RewriteFailure>> {
  const fieldText = spanFieldText(finding, context.check.input)
  if (fieldText === undefined) return err('not_rewritable')
  const generated = await generateCandidates(finding, fieldText, context)
  if (!generated.ok) return generated
  const candidates = usableCandidates(generated.value, finding, fieldText, context.fieldLimit)
  if (candidates.length === 0) return err('no_safe_rewrite')
  const survivors = await recheckCandidates(finding, candidates, context.check)
  return survivors.length > 0 ? ok({ rewrites: survivors.slice(0, MAX_REWRITES) }) : err('no_safe_rewrite')
}

/** Only copy fields can be rewritten, and only while the span still matches the field's text. */
function spanFieldText(finding: RewriteTarget, input: CheckInput): string | undefined {
  if (finding.span.source !== 'ad_field') return undefined
  const text = input.adVersion.fields[finding.span.field]
  if (text === undefined || text.slice(finding.span.start, finding.span.end) !== finding.span.text)
    return undefined
  return text
}

// ---------------------------------------------------------------------------------------------------------
// Generating

const rewritesOutput = z.object({ rewrites: z.array(z.string()) })

async function generateCandidates(
  finding: RewriteTarget,
  fieldText: string,
  context: RewriteContext,
): Promise<Result<string[], AiReason>> {
  const generated = await generateStructured('rewrite', rewritesOutput, {
    system: SYSTEM_PROMPT,
    prompt: promptFor(finding, fieldText, context),
  })
  return generated.ok ? ok(generated.value.rewrites) : generated
}

const SYSTEM_PROMPT = [
  'You rewrite one span of a US healthcare ad so it no longer breaks a regulatory or platform Rule.',
  'Keep the meaning and tone where the Rule allows. Never add a new health claim, outcome, number, guarantee or comparison.',
  'Only use claims from the Approved Claims list when one is given; otherwise make the wording more modest, not more specific.',
  'Each rewrite replaces only the quoted span and must read naturally with the text around it.',
].join('\n')

function promptFor(finding: RewriteTarget, fieldText: string, context: RewriteContext): string {
  const { start, end, text } = finding.span
  const budget = context.fieldLimit - (fieldText.length - text.length)
  const approved = context.check.input.claims?.approved ?? []
  return [
    `Rule broken: ${finding.message}`,
    `Citation: ${finding.citation}`,
    `Full field text: ${JSON.stringify(fieldText)}`,
    `Text before the span: ${JSON.stringify(fieldText.slice(0, start))}`,
    `Span to replace: ${JSON.stringify(text)}`,
    `Text after the span: ${JSON.stringify(fieldText.slice(end))}`,
    `Each replacement must be at most ${budget} characters.`,
    approved.length > 0
      ? `Approved Claims:\n${approved.map((claim) => `- ${claim.text}`).join('\n')}`
      : 'There are no Approved Claims for this Brand.',
    `Give ${REWRITE_CANDIDATES_REQUESTED} different replacements for the span, as {"rewrites": ["..."]}.`,
  ].join('\n')
}

/** Distinct, non-empty replacements that differ from the span and keep the field within its limit. */
function usableCandidates(
  texts: readonly string[],
  finding: RewriteTarget,
  fieldText: string,
  fieldLimit: number,
): RewriteCandidate[] {
  const { start, end, text: original } = finding.span
  const distinct = [...new Set(texts.map((text) => text.trim()))]
  return distinct
    .filter((text) => text.length > 0 && text !== original.trim())
    .map((text) => ({ text, fieldText: fieldText.slice(0, start) + text + fieldText.slice(end) }))
    .filter((candidate) => candidate.fieldText.length <= fieldLimit)
}

// ---------------------------------------------------------------------------------------------------------
// Re-checking

/**
 * Checks the current text once as a baseline and every candidate against the same input. A candidate
 * survives when no Finding for the same Rule remains in the replaced text and every Finding the re-check
 * raises was already in the baseline.
 */
async function recheckCandidates(
  finding: RewriteTarget,
  candidates: readonly RewriteCandidate[],
  run: RewriteContext['check'],
): Promise<RewriteCandidate[]> {
  const [baseline, ...results] = await Promise.all([
    check(run.input, run.options),
    ...candidates.map((candidate) =>
      check(withField(run.input, finding.span.field, candidate.fieldText), run.options),
    ),
  ])
  return candidates.filter((candidate, index) => {
    const found = results[index]?.findings ?? []
    const edit = editOf(finding.span, candidate.text)
    const stillThere = found.some((other) => coversTarget(other, finding, edit))
    return !stillThere && addsNoFindings(found, baseline.findings, edit)
  })
}

function withField(input: CheckInput, field: string, text: string): CheckInput {
  return { ...input, adVersion: { ...input.adVersion, fields: { ...input.adVersion.fields, [field]: text } } }
}

/** Where the Rewrite replaced text: `start`–`end` in the current field, `start`–`replacedEnd` after it. */
type Edit = { field: string; start: number; end: number; replacedEnd: number }

function editOf(span: FindingSpan, text: string): Edit {
  return { field: span.field, start: span.start, end: span.end, replacedEnd: span.start + text.length }
}

function coversTarget(other: EngineFinding, target: RewriteTarget, edit: Edit): boolean {
  return (
    other.ruleId === target.ruleId &&
    other.span.source === target.span.source &&
    other.span.field === target.span.field &&
    other.span.start <= edit.replacedEnd &&
    edit.start <= other.span.end
  )
}

/** Each re-check Finding must match its own baseline Finding; one baseline Finding never excuses two. */
function addsNoFindings(
  found: readonly EngineFinding[],
  baseline: readonly EngineFinding[],
  edit: Edit,
): boolean {
  const unmatched = [...baseline]
  return found.every((after) => {
    const index = unmatched.findIndex((before) => isSameFinding(before, after, edit))
    if (index < 0) return false
    unmatched.splice(index, 1)
    return true
  })
}

/**
 * The same Finding as before the Rewrite: same Rule and place, and no more severe. Its quote may have moved
 * or changed, since an overlapping Finding reads the rewritten words too (#48).
 */
function isSameFinding(before: EngineFinding, after: EngineFinding, edit: Edit): boolean {
  if (before.ruleId !== after.ruleId) return false
  if (before.span.source !== after.span.source || before.span.field !== after.span.field) return false
  if (SEVERITIES.indexOf(after.displaySeverity) < SEVERITIES.indexOf(before.displaySeverity)) return false
  return before.span.text === after.span.text || overlaps(spanAfterEdit(before.span, edit), after.span)
}

/** A span's place in the rewritten field: shifted when after the edit, stretched when it touches it. */
function spanAfterEdit(span: FindingSpan, edit: Edit): { start: number; end: number } {
  if (span.source !== 'ad_field' || span.field !== edit.field) return span
  const shift = edit.replacedEnd - edit.end
  return {
    start: span.start < edit.end ? Math.min(span.start, edit.start) : span.start + shift,
    end: span.end > edit.start ? Math.max(span.end + shift, edit.replacedEnd) : span.end,
  }
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end
}
