import {
  checkVerdictFor,
  displaySeverity,
  LAYERS,
  verdictForSeverities,
  worseVerdict,
  type CheckCompleteness,
  type Layer,
  type Verdict,
} from '../domain/verdict'
import { checkers as registeredCheckers } from './checkers'
import type {
  Checker,
  CheckerContext,
  CheckerCoverage,
  CheckerOutcome,
  CheckInput,
  CheckProvenance,
  CheckResult,
  EngineFinding,
  ModelCall,
} from './types'

export type CheckOptions = CheckerContext & { checkers?: readonly Checker[] }

/** Run every checker against one Ad Version and its Destination. Pure: no database, framework or generation. */
export async function check(input: CheckInput, options: CheckOptions): Promise<CheckResult> {
  const checkers = options.checkers ?? registeredCheckers
  const runs = await Promise.all(checkers.map((checker) => runChecker(checker, input, options)))
  const findings = mergeOverlapping(runs.flatMap((run) => run.findings))
  const coverage = runs.map((run) => run.coverage)
  const verdicts = verdictsByLayer(findings)
  const completeness = completenessOf(coverage)
  return {
    findings,
    verdicts,
    overallVerdict: checkVerdictFor(worseVerdict(verdicts.regulatory, verdicts.platform), completeness),
    coverage,
    completeness,
    provenance: provenanceOf(input, runs),
  }
}

function provenanceOf(input: CheckInput, runs: readonly CheckerRun[]): CheckProvenance {
  const rulePackVersions = Object.fromEntries(input.rulePacks.map((pack) => [pack.authority, pack.version]))
  const modelCall = runs.find((run) => run.modelCall)?.modelCall
  return {
    rulePackVersions,
    judge: modelCall ? { status: 'called', ...modelCall } : { status: 'not_called' },
  }
}

/**
 * Two checkers can point at the same wording (a weak lexicon match the judge then confirms). Findings for
 * the same Rule on overlapping spans of the same text collapse into the one with the highest confidence.
 */
function mergeOverlapping(findings: readonly EngineFinding[]): EngineFinding[] {
  const byConfidence = [...findings].sort((a, b) => b.confidence - a.confidence)
  return byConfidence.reduce<EngineFinding[]>(
    (kept, finding) => (kept.some((other) => overlaps(other, finding)) ? kept : [...kept, finding]),
    [],
  )
}

function overlaps(a: EngineFinding, b: EngineFinding): boolean {
  return (
    a.ruleId === b.ruleId &&
    a.span.source === b.span.source &&
    a.span.field === b.span.field &&
    a.span.start < b.span.end &&
    b.span.start < a.span.end
  )
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}

type CheckerRun = { coverage: CheckerCoverage; findings: EngineFinding[]; modelCall?: ModelCall }

async function runChecker(checker: Checker, input: CheckInput, context: CheckerContext): Promise<CheckerRun> {
  const outcome = await runSafely(checker, input, context)
  return {
    coverage: coverageFor(checker.id, outcome),
    findings: findingsFor(checker, outcome),
    modelCall: outcome.modelCall,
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

function coverageFor(checkerId: string, outcome: CheckerOutcome): CheckerCoverage {
  switch (outcome.status) {
    case 'ran':
      return { checkerId, status: 'ran' }
    case 'skipped':
      return { checkerId, status: 'skipped', reason: outcome.reason, missing: outcome.missing }
    case 'failed':
      return { checkerId, status: 'failed', reason: outcome.reason }
  }
}

function findingsFor(checker: Checker, outcome: CheckerOutcome): EngineFinding[] {
  if (outcome.status !== 'ran') return []
  return outcome.findings.map((draft) => ({
    ...draft,
    checkerId: checker.id,
    layer: draft.layer ?? checker.layer,
    displaySeverity: displaySeverity(draft.severity, draft.confidence),
  }))
}

function verdictsByLayer(findings: readonly EngineFinding[]): Record<Layer, Verdict> {
  const entries = LAYERS.map((layer) => {
    const severities = findings
      .filter((finding) => finding.layer === layer)
      .map((finding) => finding.displaySeverity)
    return [layer, verdictForSeverities(severities)] as const
  })
  return Object.fromEntries(entries) as Record<Layer, Verdict>
}
