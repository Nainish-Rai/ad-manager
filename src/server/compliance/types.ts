import type { Result } from '../domain/result'
import type { Layer, Severity, Verdict } from '../domain/verdict'

/** What one Check looks at: one Ad Version and its Destination, against the active Rule Packs. */
export type CheckInput = {
  adVersion: {
    id: string
    channel: 'meta' | 'google_search'
    fields: Record<string, string>
    imageText: { status: 'none' } | { status: 'unreadable' } | { status: 'read'; text: string }
  }
  destination:
    | { status: 'not_provided' }
    | { status: 'unreachable' | 'blocked' | 'no_text' | 'timed_out' }
    | { status: 'scanned'; url: string; text: string; pixels: readonly string[] }
  productProfile:
    { status: 'incomplete'; missing: readonly string[] } | { status: 'complete'; facts: ProductProfileFacts }
  approvedClaims: readonly { id: string; text: string }[]
  rulePacks: readonly { id: string; authority: 'fda' | 'ftc' | 'meta' | 'google'; version: number }[]
  policyFlags: Readonly<Record<string, boolean>>
}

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

/** Where in the Ad Version or Destination a Finding points. */
export type FindingSpan = {
  source: 'ad_field' | 'image_text' | 'destination'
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
  'product_profile_incomplete' | 'no_destination' | 'destination_unavailable' | 'no_image_text'

export type CheckerFailure = 'model_unavailable' | 'model_output_invalid' | 'checker_error'

export type CheckerCoverage =
  | { checkerId: string; status: 'ran' }
  | { checkerId: string; status: 'skipped'; reason: SkipReason }
  | { checkerId: string; status: 'failed'; reason: CheckerFailure }

/** "No Findings" is only shown when coverage is complete (#2, section 4). */
export type CheckResult = {
  findings: readonly EngineFinding[]
  verdicts: Record<Layer, Verdict>
  overallVerdict: Verdict
  coverage: readonly CheckerCoverage[]
  completeness: 'complete' | 'with_gaps'
}

/** Model access is a parameter so the engine stays pure and tests can inject a mock model. */
export type StructuredModel = {
  generateStructured<T>(
    task: 'judge',
    schema: import('zod').ZodType<T>,
    input: { system: string; prompt: string },
  ): Promise<Result<T, string>>
}

export type CheckerContext = { model: StructuredModel }

export type CheckerFindingDraft = Omit<EngineFinding, 'checkerId' | 'layer' | 'displaySeverity'>

export type CheckerOutcome =
  | { status: 'ran'; findings: readonly CheckerFindingDraft[] }
  | { status: 'skipped'; reason: SkipReason }
  | { status: 'failed'; reason: CheckerFailure }

/** One deterministic or model-backed check. Register it in `checkers/index.ts`. */
export interface Checker {
  id: string
  layer: Layer
  run(input: CheckInput, context: CheckerContext): Promise<CheckerOutcome>
}
