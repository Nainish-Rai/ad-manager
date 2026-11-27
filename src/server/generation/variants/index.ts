import { generateStructured, type AiReason } from '../../ai'
import {
  check,
  type CheckInput,
  type CheckOptions,
  type CheckResult,
  type EngineFinding,
} from '../../compliance'
import { err, ok, type Result } from '../../domain/result'
import { passesClaimsGate } from './claims-gate'
import { MAX_FIX_LOOP_ROUNDS, VARIANTS_PER_BRIEF } from './limits'
import {
  copySchema,
  describeGroups,
  toCopy,
  toFields,
  type VariantFieldGroup,
  type VariantFields,
} from './copy'

export type { VariantFieldGroup, VariantFields } from './copy'
export { MAX_FIX_LOOP_ROUNDS, VARIANTS_PER_BRIEF } from './limits'

/**
 * Variants from a Brief (#17). Drafts candidates whose health claims come only from the Brand's Approved
 * Claims, drops every candidate the claims gate rejects, then runs each Variant through Check → revise for up
 * to MAX_FIX_LOOP_ROUNDS rounds. Each revision is a candidate too: it must pass the claims gate, and the
 * Variant keeps whichever round's copy had the fewest serious Findings.
 */

/** Ask for more than we keep, since the claims gate drops some candidates. */
export const VARIANT_CANDIDATES_REQUESTED = 8
/** Drafting asks again once for the Variants still missing after the claims gate. */
export const MAX_DRAFT_ATTEMPTS = 2
export const REVISION_CANDIDATES_REQUESTED = 2

export type VariantFailure = 'no_claim_safe_variant' | 'check_failed'

export type VariantBrief = { brandName: string; audience: string; angle: string; channelLabel: string }

export type VariantContext = {
  groups: readonly VariantFieldGroup[]
  /** The Check input and options for the Brand; each candidate is checked with its own fields swapped in. */
  check: { input: CheckInput; options: CheckOptions }
  onProgress: (update: VariantUpdate) => Promise<void>
}

/** Progress of one Variant, by position (0 to VARIANTS_PER_BRIEF - 1). */
export type VariantUpdate =
  | { position: number; status: 'checking'; round: number; fields: VariantFields }
  | { position: number; status: 'done'; round: number; fields: VariantFields; result: CheckResult }
  | {
      position: number
      status: 'done_with_findings'
      round: number
      fields: VariantFields
      result: CheckResult
    }
  | { position: number; status: 'failed'; reason: VariantFailure }

/** Fails only when no Variant could be drafted at all; otherwise each Variant's outcome arrives as progress. */
export async function generateVariants(
  brief: VariantBrief,
  context: VariantContext,
): Promise<Result<void, AiReason>> {
  const drafted = await draftVariants(brief, context)
  if (!drafted.ok) return drafted
  const positions = Array.from({ length: VARIANTS_PER_BRIEF }, (_, position) => position)
  await Promise.all(
    positions.map((position) => {
      const fields = drafted.value[position]
      if (!fields) return context.onProgress({ position, status: 'failed', reason: 'no_claim_safe_variant' })
      return fixLoop(position, fields, context)
    }),
  )
  return ok(undefined)
}

// ---------------------------------------------------------------------------------------------------------
// Drafting

async function draftVariants(
  brief: VariantBrief,
  context: VariantContext,
): Promise<Result<VariantFields[], AiReason>> {
  const kept: VariantFields[] = []
  let unverified = false
  for (let attempt = 0; attempt < MAX_DRAFT_ATTEMPTS && kept.length < VARIANTS_PER_BRIEF; attempt++) {
    const generated = await generateStructured('generation', copySchema(context.groups), {
      system: DRAFT_SYSTEM,
      prompt: draftPrompt(brief, context, kept),
    })
    if (!generated.ok) {
      if (kept.length === 0) return generated
      break
    }
    const candidates = generated.value.variants
      .map((copy) => toFields(context.groups, copy))
      .filter((fields): fields is VariantFields => fields !== undefined)
    const gated = await gateCandidates(distinctFrom(candidates, kept), context)
    unverified ||= gated.unverified
    kept.push(...gated.passed.slice(0, VARIANTS_PER_BRIEF - kept.length))
  }
  // Every candidate failed the gate because the claims checker couldn't run: that is the model, not the copy.
  if (kept.length === 0 && unverified) return err('ai_unavailable')
  return ok(kept)
}

async function gateCandidates(
  candidates: readonly VariantFields[],
  context: VariantContext,
): Promise<{ passed: VariantFields[]; unverified: boolean }> {
  const outcomes = await Promise.all(
    candidates.map((fields) =>
      passesClaimsGate(withFields(context.check.input, fields), context.check.options),
    ),
  )
  return {
    passed: candidates.filter((_, index) => outcomes[index]?.status === 'passed'),
    unverified: outcomes.some((outcome) => outcome.status === 'unverified'),
  }
}

function distinctFrom(candidates: readonly VariantFields[], kept: readonly VariantFields[]): VariantFields[] {
  const seen = new Set(kept.map(fieldsKey))
  return candidates.filter((fields) => {
    const key = fieldsKey(fields)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function fieldsKey(fields: VariantFields): string {
  return JSON.stringify(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)))
}

const DRAFT_SYSTEM = [
  'You write US healthcare ads for a telehealth or pharmacy Brand. Every ad must follow FDA, FTC, Meta and Google rules.',
  'Health claims (what the product does for the body, results, numbers, time frames, safety) may only restate the Approved Claims you are given, without adding to them.',
  'When there are no Approved Claims, write no health claims at all: describe the service, access, convenience, process and price instead.',
  'Never promise outcomes, guarantee results, use before/after framing, superlatives like "best" or "#1", or urgency that pressures a medical decision.',
  'Give each ad a different approach to the angle. Stay within every character limit.',
].join('\n')

function draftPrompt(brief: VariantBrief, context: VariantContext, kept: readonly VariantFields[]): string {
  const approved = context.check.input.claims?.approved ?? []
  const wanted = kept.length === 0 ? VARIANT_CANDIDATES_REQUESTED : VARIANT_CANDIDATES_REQUESTED - kept.length
  return [
    `Brand: ${brief.brandName}`,
    `Audience: ${brief.audience}`,
    `Angle: ${brief.angle}`,
    `Channel: ${brief.channelLabel}`,
    approvedClaimsBlock(approved),
    `Each ad has these fields:\n${describeGroups(context.groups)}`,
    kept.length > 0
      ? `These ads are already written; write different ones:\n${kept.map((fields) => JSON.stringify(toCopy(context.groups, fields))).join('\n')}`
      : '',
    `Write ${wanted} different ads as {"variants": [...]}.`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function approvedClaimsBlock(approved: NonNullable<CheckInput['claims']>['approved']): string {
  if (approved.length === 0) return 'Approved Claims: none. Write no health claims.'
  return `Approved Claims (the only health claims allowed):\n${approved.map((claim) => `- ${claim.text}`).join('\n')}`
}

// ---------------------------------------------------------------------------------------------------------
// Check → revise

type Round = { round: number; fields: VariantFields; result: CheckResult }

async function fixLoop(position: number, drafted: VariantFields, context: VariantContext): Promise<void> {
  try {
    let fields = drafted
    let best: Round | undefined
    for (let round = 1; round <= MAX_FIX_LOOP_ROUNDS; round++) {
      await context.onProgress({ position, status: 'checking', round, fields })
      const result = await check(withFields(context.check.input, fields), context.check.options)
      const current = { round, fields, result }
      if (!best || seriousness(result) <= seriousness(best.result)) best = current
      if (fixableFindings(result).length === 0 || round === MAX_FIX_LOOP_ROUNDS) break
      const revised = await reviseVariant(fields, fixableFindings(result), context)
      if (!revised) break
      fields = revised
    }
    if (!best) return
    const status = fixableFindings(best.result).length > 0 ? 'done_with_findings' : 'done'
    await context.onProgress({
      position,
      status,
      round: best.round,
      fields: best.fields,
      result: best.result,
    })
  } catch (error) {
    console.error('Variant Check failed at position', position, error)
    await context.onProgress({ position, status: 'failed', reason: 'check_failed' })
  }
}

/** Findings a revision should clear: everything that affects the Verdict. S4 is informational. */
function fixableFindings(result: CheckResult): EngineFinding[] {
  return result.findings.filter((finding) => finding.displaySeverity !== 'S4')
}

/** Lower is better: any S1 outweighs any number of S2 and S3 Findings. */
function seriousness(result: CheckResult): number {
  return fixableFindings(result).reduce(
    (total, finding) => total + (finding.displaySeverity === 'S1' ? 100 : 1),
    0,
  )
}

/** One revision of the whole Variant for its Findings; the first candidate that passes the claims gate wins. */
async function reviseVariant(
  fields: VariantFields,
  findings: readonly EngineFinding[],
  context: VariantContext,
): Promise<VariantFields | undefined> {
  const generated = await generateStructured('rewrite', copySchema(context.groups), {
    system: REVISE_SYSTEM,
    prompt: revisePrompt(fields, findings, context),
  })
  if (!generated.ok) return undefined
  const candidates = generated.value.variants
    .map((copy) => toFields(context.groups, copy))
    .filter((candidate): candidate is VariantFields => candidate !== undefined)
    .filter((candidate) => fieldsKey(candidate) !== fieldsKey(fields))
  const gated = await gateCandidates(candidates, context)
  return gated.passed[0]
}

const REVISE_SYSTEM = [
  'You revise a US healthcare ad so it no longer breaks the regulatory and platform Rules listed.',
  'Change only what the Findings need. Keep the approach and tone where the Rules allow.',
  'Never add a health claim, outcome, number, guarantee or comparison beyond the Approved Claims you are given.',
  'Stay within every character limit.',
].join('\n')

function revisePrompt(
  fields: VariantFields,
  findings: readonly EngineFinding[],
  context: VariantContext,
): string {
  return [
    approvedClaimsBlock(context.check.input.claims?.approved ?? []),
    `The ad's fields:\n${describeGroups(context.groups)}`,
    `Current ad: ${JSON.stringify(toCopy(context.groups, fields))}`,
    `Findings to fix:\n${findings.map((finding) => `- ${finding.message} (wording: ${JSON.stringify(finding.span.text)}; ${finding.citation})`).join('\n')}`,
    `Write ${REVISION_CANDIDATES_REQUESTED} different revisions as {"variants": [...]}.`,
  ].join('\n\n')
}

function withFields(input: CheckInput, fields: VariantFields): CheckInput {
  return { ...input, adVersion: { ...input.adVersion, fields } }
}
