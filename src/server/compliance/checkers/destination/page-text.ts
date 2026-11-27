import type {
  Checker,
  CheckerContext,
  CheckerFailure,
  CheckerFindingDraft,
  CheckerOutcome,
  CheckInput,
} from '../../types'

/** The field name the page text gets while sibling checkers read it as if it were ad copy. */
const PAGE_TEXT_FIELD = 'destination_page_text'

const DESTINATION_CHECKER_IDS = new Set(['destination-page-text', 'destination-pixels'])

/**
 * Runs every other registered checker on the Destination's visible text, as if it were one ad field, and labels
 * what they find as Destination Findings. Only Findings that point at a span of the page text are kept: Findings
 * about the Ad as a whole (a missing disclosure, certification gating) stay with the Ad's own run.
 *
 * `siblings` is read at run time so the checker list can register this checker without an import cycle.
 */
export function createDestinationPageTextChecker(siblings: () => readonly Checker[]): Checker {
  return {
    id: 'destination-page-text',
    layer: 'regulatory',
    async run(input, context) {
      if (input.destination.status === 'not_provided') return { status: 'skipped', reason: 'no_destination' }
      if (input.destination.status !== 'scanned') {
        return { status: 'skipped', reason: 'destination_unavailable' }
      }
      const pageInput = asPageInput(input, input.destination.text)
      const checkers = siblings().filter((checker) => !DESTINATION_CHECKER_IDS.has(checker.id))
      const outcomes = await Promise.all(checkers.map((checker) => runSafely(checker, pageInput, context)))
      return combine(checkers, outcomes)
    },
  }
}

/** The page text in place of the Ad's copy; no image text and no Destination, so nothing is checked twice. */
function asPageInput(input: CheckInput, text: string): CheckInput {
  return {
    ...input,
    adVersion: { ...input.adVersion, fields: { [PAGE_TEXT_FIELD]: text }, imageText: { status: 'none' } },
    destination: { status: 'not_provided' },
  }
}

async function runSafely(
  checker: Checker,
  input: CheckInput,
  context: CheckerContext,
): Promise<CheckerOutcome> {
  try {
    return await checker.run(input, context)
  } catch {
    return { status: 'failed', reason: 'checker_error' }
  }
}

/** A sibling that fails on the page text fails this run: an unchecked Destination never reads as clean. */
function combine(checkers: readonly Checker[], outcomes: readonly CheckerOutcome[]): CheckerOutcome {
  const failure = outcomes.find((outcome) => outcome.status === 'failed')
  if (failure) return { status: 'failed', reason: failureReason(failure) }
  const findings = outcomes.flatMap((outcome, index) => pageFindings(outcome, checkers[index]))
  return { status: 'ran', findings }
}

function failureReason(outcome: CheckerOutcome): CheckerFailure {
  return outcome.status === 'failed' ? outcome.reason : 'checker_error'
}

function pageFindings(outcome: CheckerOutcome, checker: Checker | undefined): CheckerFindingDraft[] {
  if (outcome.status !== 'ran' || !checker) return []
  return outcome.findings.filter(pointsAtPageText).map((finding) => ({
    ...finding,
    layer: finding.layer ?? checker.layer,
    span: { ...finding.span, source: 'destination', field: 'page_text' },
  }))
}

function pointsAtPageText(finding: CheckerFindingDraft): boolean {
  const { span } = finding
  return span.source === 'ad_field' && span.field === PAGE_TEXT_FIELD && span.end > span.start
}
