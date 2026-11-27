import { z } from 'zod'

import { err, ok, type Result } from '../../../domain/result'
import type {
  ApprovedClaimRef,
  CheckerContext,
  CheckerFailure,
  ClaimCandidate,
  StructuredModel,
} from '../../types'
import { failureFor, type ExtractedClaim } from './extract'

/** How one Ad Claim relates to the Brand's Approved Claims. */
export type ClaimMatch =
  | {
      status: 'matched'
      claim: ExtractedClaim
      approvedClaim: ApprovedClaimRef
      confidence: number
      rationale: string
    }
  | {
      status: 'partially_matched'
      claim: ExtractedClaim
      approvedClaim: ApprovedClaimRef
      unsupportedPart: string
      confidence: number
      rationale: string
    }
  | { status: 'unmatched'; claim: ExtractedClaim; confidence: number; rationale: string }

export const CANDIDATES_PER_CLAIM = 5
/** Below this cosine similarity an Approved Claim is not worth asking the model about. */
export const MIN_CANDIDATE_SIMILARITY = 0.3
/** Without vector search, the whole library goes to the model; past this size only the first entries do. */
export const MAX_LIBRARY_WITHOUT_SEARCH = 30

const judgementsSchema = z.object({
  judgements: z.array(
    z.object({
      claimIndex: z.number().int().nonnegative(),
      verdict: z.enum(['supported', 'partially_supported', 'unsupported']),
      // Plain strings, empty for "none": MiniMax rejects nullable (["string", "null"]) schema types.
      approvedClaimId: z.string(),
      unsupportedPart: z.string(),
      confidence: z.number().min(0).max(1),
      rationale: z.string(),
    }),
  ),
})
type Judgement = z.infer<typeof judgementsSchema>['judgements'][number]

const ENTAILMENT_SYSTEM = `You decide whether Claims in a telehealth ad are substantiated by a Brand's Approved Claims.
For each Claim you get the nearest Approved Claims. Judge each Claim once:
- supported: one Approved Claim states the same thing or something stronger; the ad adds nothing beyond it.
- partially_supported: one Approved Claim supports part of it, but the ad adds a number, magnitude, time frame,
  population, certainty or outcome the Approved Claim does not state. Put the added words in unsupportedPart.
- unsupported: no Approved Claim supports it.
approvedClaimId is the id of the Approved Claim you relied on ("" when unsupported); unsupportedPart is ""
unless partially_supported. Be strict: similar topic is not support. confidence is how sure you are of the verdict.`

/** Compare each Ad Claim with its nearest Approved Claims (vector search, then model entailment). */
export async function matchToApprovedClaims(
  claims: readonly ExtractedClaim[],
  approved: readonly ApprovedClaimRef[],
  context: CheckerContext,
): Promise<Result<ClaimMatch[], CheckerFailure>> {
  if (claims.length === 0) return ok([])
  const candidates = await candidatesFor(claims, approved, context)
  if (!candidates.ok) return candidates
  const judgements = await judge(claims, candidates.value, context.model)
  if (!judgements.ok) return judgements
  return ok(
    claims.map((claim, index) => matchFor(claim, candidates.value[index] ?? [], judgements.value[index])),
  )
}

async function candidatesFor(
  claims: readonly ExtractedClaim[],
  approved: readonly ApprovedClaimRef[],
  context: CheckerContext,
): Promise<Result<ClaimCandidate[][], CheckerFailure>> {
  if (!context.claimSearch) {
    const library = approved.slice(0, MAX_LIBRARY_WITHOUT_SEARCH)
    return ok(claims.map(() => library.map((approvedClaim) => ({ approvedClaim, similarity: 1 }))))
  }
  const found = await context.claimSearch.findSimilar(
    claims.map((claim) => claim.text),
    CANDIDATES_PER_CLAIM,
  )
  if (!found.ok) return err('checker_error')
  return ok(
    claims.map((_, index) =>
      (found.value[index] ?? []).filter((candidate) => candidate.similarity >= MIN_CANDIDATE_SIMILARITY),
    ),
  )
}

/** One model call for every Claim that has candidates; Claims without candidates are unmatched outright. */
async function judge(
  claims: readonly ExtractedClaim[],
  candidates: readonly ClaimCandidate[][],
  model: StructuredModel,
): Promise<Result<(Judgement | undefined)[], CheckerFailure>> {
  const askable = claims.flatMap((_, index) => ((candidates[index] ?? []).length > 0 ? [index] : []))
  if (askable.length === 0) return ok(claims.map(() => undefined))
  const result = await model.generateStructured('judge', judgementsSchema, {
    system: ENTAILMENT_SYSTEM,
    prompt: askable.map((index) => promptFor(index, claims[index]!, candidates[index]!)).join('\n\n'),
  })
  if (!result.ok) return err(failureFor(result.reason))
  return ok(claims.map((_, index) => result.value.judgements.find((entry) => entry.claimIndex === index)))
}

function promptFor(index: number, claim: ExtractedClaim, candidates: readonly ClaimCandidate[]): string {
  const listed = candidates.map(
    (candidate) => `  [${candidate.approvedClaim.id}] ${candidate.approvedClaim.text}`,
  )
  return `Claim ${index}: "${claim.text}"\nApproved Claims:\n${listed.join('\n')}`
}

function matchFor(
  claim: ExtractedClaim,
  candidates: readonly ClaimCandidate[],
  judgement: Judgement | undefined,
): ClaimMatch {
  if (!judgement) {
    return {
      status: 'unmatched',
      claim,
      confidence: claim.confidence,
      rationale: 'No Approved Claim is close to this Claim.',
    }
  }
  const approvedClaim = candidates.find(
    (candidate) => candidate.approvedClaim.id === judgement.approvedClaimId,
  )
  const { confidence, rationale } = judgement
  switch (judgement.verdict) {
    case 'supported':
      if (approvedClaim)
        return { status: 'matched', claim, approvedClaim: approvedClaim.approvedClaim, confidence, rationale }
      return { status: 'unmatched', claim, confidence, rationale }
    case 'partially_supported':
      if (approvedClaim) {
        return {
          status: 'partially_matched',
          claim,
          approvedClaim: approvedClaim.approvedClaim,
          unsupportedPart: judgement.unsupportedPart.trim() || claim.text,
          confidence,
          rationale,
        }
      }
      return { status: 'unmatched', claim, confidence, rationale }
    case 'unsupported':
      return { status: 'unmatched', claim, confidence, rationale }
  }
}
