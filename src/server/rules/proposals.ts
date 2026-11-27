import { z } from 'zod'

import { WORDING_RULE_CHECK } from '../compliance/checkers/rule-data'
import { LAYERS, SEVERITIES } from '../domain/verdict'

/**
 * What a drafted Rule change proposes, as stored on `rule_changes.proposal` (#18). The row's `kind` picks the
 * shape: a new Rule, a change to a Rule's wording or patterns, a Precedent linked to a Rule, a retired Rule,
 * or a Policy Flag. Approving one applies it to a copy of the Rule Pack (the next version).
 */

/** Confidence for a drafted lexicon phrase: at or above the low-confidence threshold, so it is a Finding. */
export const DRAFTED_PATTERN_CONFIDENCE = 0.7

const lexiconEntry = z
  .union([z.string().min(1), z.object({ pattern: z.string().min(1), confidence: z.number().min(0).max(1) })])
  .transform((entry) =>
    typeof entry === 'string'
      ? { pattern: phrasePattern(entry), confidence: DRAFTED_PATTERN_CONFIDENCE }
      : entry,
  )

export const addRuleProposal = z.object({
  action: z.literal('add_rule').default('add_rule'),
  code: z.string().min(1),
  layer: z.enum(LAYERS),
  title: z.string().min(1),
  defaultSeverity: z.enum(SEVERITIES),
  sourceText: z.string().min(1),
  sourceUrl: z.string().min(1),
  effectiveDate: z.string().min(1),
  data: z.looseObject({
    lexicon: z.array(lexiconEntry).default([]).transform(uniquePatterns),
    judgeGuidance: z.string().optional(),
  }),
  rationale: z.string().optional(),
})

const changeWordingProposal = z.object({
  action: z.literal('change_wording'),
  ruleCode: z.string().min(1),
  title: z.string().min(1).optional(),
  sourceText: z.string().min(1).optional(),
  addPatterns: z.array(lexiconEntry).default([]).transform(uniquePatterns),
  removePatterns: z.array(z.string()).default([]),
  judgeGuidance: z.string().min(1).optional(),
  rationale: z.string().optional(),
})

export const PRECEDENT_KINDS = ['warning_letter', 'untitled_letter', 'ftc_action'] as const

const linkPrecedentProposal = z.object({
  action: z.literal('link_precedent'),
  ruleCode: z.string().min(1),
  precedent: z.object({
    kind: z.enum(PRECEDENT_KINDS),
    company: z.string().min(1),
    issuedOn: z.string().min(1),
    url: z.string().min(1),
    quotedText: z.string().min(1),
  }),
  rationale: z.string().optional(),
})

const retireRuleProposal = z.object({
  action: z.literal('retire_rule').default('retire_rule'),
  ruleCode: z.string().min(1),
  rationale: z.string().optional(),
})

const setPolicyFlagProposal = z.object({
  action: z.literal('set_policy_flag').default('set_policy_flag'),
  key: z.string().min(1),
  enabled: z.boolean(),
  rationale: z.string().optional(),
})

export type AddRuleProposal = z.output<typeof addRuleProposal>
export type ChangeWordingProposal = z.output<typeof changeWordingProposal>
export type LinkPrecedentProposal = z.output<typeof linkPrecedentProposal>
export type RuleChangeProposal =
  | AddRuleProposal
  | ChangeWordingProposal
  | LinkPrecedentProposal
  | z.output<typeof retireRuleProposal>
  | z.output<typeof setPolicyFlagProposal>

export type RuleChangeKind = 'add_rule' | 'change_rule' | 'retire_rule' | 'set_policy_flag'

const SCHEMAS = {
  add_rule: addRuleProposal,
  change_rule: z.discriminatedUnion('action', [changeWordingProposal, linkPrecedentProposal]),
  retire_rule: retireRuleProposal,
  set_policy_flag: setPolicyFlagProposal,
} satisfies Record<RuleChangeKind, z.ZodType<RuleChangeProposal>>

/** A stored proposal, or `undefined` when it no longer parses (shown as an invalid draft, never applied). */
export function parseProposal(kind: RuleChangeKind, proposal: unknown): RuleChangeProposal | undefined {
  const parsed = SCHEMAS[kind].safeParse(proposal)
  return parsed.success ? parsed.data : undefined
}

export function kindOf(proposal: RuleChangeProposal): RuleChangeKind {
  switch (proposal.action) {
    case 'add_rule':
      return 'add_rule'
    case 'change_wording':
    case 'link_precedent':
      return 'change_rule'
    case 'retire_rule':
      return 'retire_rule'
    case 'set_policy_flag':
      return 'set_policy_flag'
  }
}

/** The Rule `data` a new wording Rule gets: lexicon patterns and the LLM judge's guidance. */
export function wordingRuleData(proposal: AddRuleProposal): Record<string, unknown> {
  const { lexicon, judgeGuidance, ...rest } = proposal.data
  return {
    ...rest,
    check: WORDING_RULE_CHECK,
    lexicon,
    judgeGuidance: judgeGuidance?.trim() || `${proposal.title}. ${proposal.sourceText}`,
  }
}

/** A literal phrase as a case-insensitive pattern: special characters escaped, any run of spaces or hyphens alike. */
export function phrasePattern(phrase: string): string {
  return phrase
    .trim()
    .split(/[\s-]+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[\\s-]+')
}

function uniquePatterns<T extends { pattern: string }>(entries: T[]): T[] {
  return [...new Map(entries.map((entry) => [entry.pattern, entry])).values()]
}
