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
  CheckResult,
  EngineFinding,
} from './types'

export type CheckOptions = CheckerContext & { checkers?: readonly Checker[] }

/** Run every checker against one Ad Version and its Destination. Pure: no database, framework or generation. */
export async function check(input: CheckInput, options: CheckOptions): Promise<CheckResult> {
  const checkers = options.checkers ?? registeredCheckers
  const runs = await Promise.all(checkers.map((checker) => runChecker(checker, input, options)))
  const findings = runs.flatMap((run) => run.findings)
  const coverage = runs.map((run) => run.coverage)
  const verdicts = verdictsByLayer(findings)
  const completeness = completenessOf(coverage)
  return {
    findings,
    verdicts,
    overallVerdict: checkVerdictFor(worseVerdict(verdicts.regulatory, verdicts.platform), completeness),
    coverage,
    completeness,
  }
}

function completenessOf(coverage: readonly CheckerCoverage[]): CheckCompleteness {
  if (coverage.some((entry) => entry.status === 'failed')) return 'incomplete'
  if (coverage.some((entry) => entry.status === 'skipped')) return 'with_skipped_checks'
  return 'complete'
}

type CheckerRun = { coverage: CheckerCoverage; findings: EngineFinding[] }

async function runChecker(checker: Checker, input: CheckInput, context: CheckerContext): Promise<CheckerRun> {
  const outcome = await runSafely(checker, input, context)
  return { coverage: coverageFor(checker.id, outcome), findings: findingsFor(checker, outcome) }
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
