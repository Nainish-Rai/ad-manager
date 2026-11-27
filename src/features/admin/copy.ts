import type { Authority } from '@/server/compliance'
import type { RecheckRunView, RegulatorySource } from '@/server/services/rules-queries'
import type { RuleChangeProposal } from '@/server/rules/proposals'
import type { BadgeProps } from '@/ui/badge'

type Tone = NonNullable<BadgeProps['variant']>

export const AUTHORITY_LABELS: Record<Authority, string> = {
  fda: 'FDA',
  ftc: 'FTC',
  meta: 'Meta',
  google: 'Google',
}

export const SOURCE_LABELS: Record<RegulatorySource, string> = {
  federal_register: 'Federal Register',
  fda_rss: 'FDA release',
  ftc_rss: 'FTC release',
  fda_warning_letters: 'FDA warning letter',
  opdp_untitled_letters: 'OPDP untitled letter',
}

export const ACTION_LABELS: Record<RuleChangeProposal['action'], string> = {
  add_rule: 'New Rule',
  change_wording: 'Changed wording',
  link_precedent: 'New Precedent',
  retire_rule: 'Retire Rule',
  set_policy_flag: 'Policy Flag',
}

export const RECHECK_STATE_COPY: Record<RecheckRunView['state'], { label: string; tone: Tone }> = {
  running: { label: 'Re-check running', tone: 'info' },
  interrupted: { label: 'Interrupted', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  completed_with_failures: { label: 'Some Ads could not be checked', tone: 'warning' },
  failed: { label: 'Failed', tone: 'destructive' },
}

export const TRIGGER_LABELS: Record<RecheckRunView['trigger'], string> = {
  rule_change: 'an approved Rule change',
  policy_flag: 'a Policy Flag change',
}

export const POLICY_FLAG_LABELS: Record<string, string> = {
  adequate_provision_allowed: 'Adequate provision allowed',
}
