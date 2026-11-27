import type { ZodType } from 'zod'

import type { Result } from '../domain/result'
import type { CheckCompleteness, CheckVerdict, Layer, Severity, Verdict } from '../domain/verdict'

/** What one Check looks at: one Ad Version and its Destination, against the active Rules. */
export type CheckInput = {
  adVersion: {
    id: string
    channel: 'meta' | 'google_search'
    fields: Record<string, string>
    imageText: { status: 'none' } | { status: 'unreadable' } | { status: 'read'; text: string }
    /** The image creative and what the vision model saw in it (#9). Absent when the Ad Version has no image. */
    image?: { path: string; beforeAfter: BeforeAfterReading }
  }
  destination:
    | { status: 'not_provided' }
    | { status: 'unreachable' | 'blocked' | 'no_text' | 'timed_out' }
    /** A JS-only page (#8): no text to check, but the pixels in its source still count. */
    | { status: 'no_text'; url: string; pixels: readonly string[] }
    | { status: 'scanned'; url: string; text: string; pixels: readonly string[] }
  /** Facts present so far; a checker uses the facts it needs and skips naming the ones that are missing. */
  productProfile: { facts: Partial<ProductProfileFacts>; missing: readonly ProductProfileFact[] }
  /** The active Rules from the selected Rule Packs, with their Policy Flags applied. */
  rules: readonly CheckRule[]
  rulePacks: readonly { id: string; authority: Authority; version: number }[]
  policyFlags: Readonly<Record<string, boolean>>
  /** The Brand's Approved Claims library (#10). Absent until that slice supplies it. */
  claims?: { approved: readonly ApprovedClaimRef[] }
}

export type Authority = 'fda' | 'ftc' | 'meta' | 'google'

/** Whether the image creative shows before/after imagery, or why the vision model could not tell (#9). */
export type BeforeAfterReading =
  | { status: 'detected'; confidence: number; description: string }
  | { status: 'not_detected' }
  | { status: 'unavailable'; reason: 'model_unavailable' | 'model_output_invalid' }

export type ProductProfileFacts = {
  prescription: boolean
  compounded: boolean
  compoundingPharmacy: string
  activeIngredient: string
  relatedBrandNameDrug: string
  certificationStatus: 'none' | 'pending' | 'certified'
  requiredDisclosures: readonly string[]
  safetyInformation: string
}

export type ProductProfileFact = keyof ProductProfileFacts

/** One active Rule as checkers see it. `data` holds rule-specific configuration (lexicon patterns, conditions). */
export type CheckRule = {
  id: string
  code: string
  rulePackId: string
  authority: Authority
  title: string
  layer: Layer
  severity: Severity
  citation: { sourceText: string; sourceUrl: string; effectiveDate: string }
  data: Readonly<Record<string, unknown>>
}

export type ApprovedClaimRef = {
  id: string
  text: string
  sourceDocumentId: string
  sourcePage: number
  /** Shown with a match so a Reviewer sees which document supports a Claim (#10). */
  sourceDocumentTitle?: string
}

/** The Approved Claims nearest to one text, most similar first. `similarity` is cosine similarity in [-1, 1]. */
export type ClaimCandidate = { approvedClaim: ApprovedClaimRef; similarity: number }

/** Vector search over the Brand's Approved Claims, supplied by the service layer (#10). */
export type ClaimSearch = {
  findSimilar(texts: readonly string[], limit: number): Promise<Result<ClaimCandidate[][], string>>
}

/** Where in the Ad Version or Destination a Finding points. */
export type FindingSpan = {
  /** `image` points at the imagery itself (before/after), `image_text` at text read from the image. */
  source: 'ad_field' | 'image_text' | 'destination' | 'image'
  /** For `image` and `image_text` spans, the stored image path. */
  field: string
  start: number
  end: number
  text: string
}

export type EngineFinding = {
  checkerId: string
  ruleId: string
  layer: Layer
  severity: Severity
  /** Severity after the low-confidence rule; this is what the Verdict uses. */
  displaySeverity: Severity
  confidence: number
  span: FindingSpan
  citation: string
  message: string
}

export type SkipReason =
  | 'product_profile_incomplete'
  | 'no_destination'
  | 'destination_unavailable'
  | 'no_image_text'
  | 'no_claims_library'
  /** The LLM judge could not reach the model (not configured, outage, timeout, rate limit). */
  | 'judge_unavailable'
  | 'no_image'
  | 'image_unreadable'
  | 'vision_unavailable'

export type CheckerFailure = 'model_unavailable' | 'model_output_invalid' | 'checker_error'

export type CheckerCoverage =
  | { checkerId: string; status: 'ran' }
  | { checkerId: string; status: 'skipped'; reason: SkipReason; missing?: readonly string[] }
  | { checkerId: string; status: 'failed'; reason: CheckerFailure }

/**
 * "No Findings" is only shown when `completeness` is complete (#2, section 4). An incomplete Check (a checker
 * failed) never reads as Compliant: the lifecycle moves the Ad to check_incomplete unless an S1 blocks it.
 */
export type CheckResult = {
  findings: readonly EngineFinding[]
  verdicts: Record<Layer, Verdict>
  /** Worse of the Layer Verdicts, or `incomplete` when a checker failed and no S1 was found. */
  overallVerdict: CheckVerdict
  coverage: readonly CheckerCoverage[]
  completeness: CheckCompleteness
  /** What the Check ran with, recorded on the Check so a result can be reproduced and shown as stale. */
  provenance: CheckProvenance
}

/** One model call a checker made: the model id and a hash of the system prompt it sent. */
export type ModelCall = { model: string; promptHash: string }

export type CheckProvenance = {
  rulePackVersions: Partial<Record<Authority, number>>
  judge: { status: 'not_called' } | ({ status: 'called' } & ModelCall)
}

/** Model access is a parameter so the engine stays pure and tests can inject a mock model. */
export type StructuredModel = {
  generateStructured<T>(
    task: 'judge',
    schema: ZodType<T>,
    input: { system: string; prompt: string },
  ): Promise<Result<T, string>>
  /** The model id behind a task, recorded on the Check. */
  modelIdFor?(task: 'judge'): string
}

export type CheckerContext = {
  model: StructuredModel
  /** Without it, the claims checker compares each Claim against the whole (small) library. */
  claimSearch?: ClaimSearch
}

/** A Finding as a checker reports it. `layer` comes from the Rule; it defaults to the checker's layer. */
export type CheckerFindingDraft = Omit<EngineFinding, 'checkerId' | 'layer' | 'displaySeverity'> & {
  layer?: Layer
}

export type CheckerOutcome = (
  | { status: 'ran'; findings: readonly CheckerFindingDraft[] }
  | { status: 'skipped'; reason: SkipReason; missing?: readonly string[] }
  | { status: 'failed'; reason: CheckerFailure }
) & { modelCall?: ModelCall }

/** One deterministic or model-backed check. Register it in `checkers/index.ts`. */
export interface Checker {
  id: string
  /** Default Layer for Findings that don't name one. */
  layer: Layer
  run(input: CheckInput, context: CheckerContext): Promise<CheckerOutcome>
}
