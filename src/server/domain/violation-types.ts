/**
 * The fixed taxonomy of violations FDA and FTC letters cite in telehealth advertising (#7). Precedents and the
 * eval set label quoted claims with these; Rules opt in through `rules.data.violationTypes`.
 */
export const VIOLATION_TYPES = [
  'risk_omission_or_minimization',
  'unsubstantiated_efficacy',
  'misleading_superiority',
  'off_label',
  'compounded_sameness',
  'obscured_compounder',
  'ftc_unsubstantiated_claim',
  'deceptive_endorsement',
  'health_data_sharing',
] as const
export type ViolationType = (typeof VIOLATION_TYPES)[number]

export const VIOLATION_TYPE_LABELS: Record<ViolationType, string> = {
  risk_omission_or_minimization: 'Omission or minimization of risk',
  unsubstantiated_efficacy: 'Unsubstantiated efficacy',
  misleading_superiority: 'Misleading superiority',
  off_label: 'Off-label promotion',
  compounded_sameness: 'Compounded sameness',
  obscured_compounder: 'Obscured compounder',
  ftc_unsubstantiated_claim: 'FTC unsubstantiated claim',
  deceptive_endorsement: 'Deceptive endorsement',
  health_data_sharing: 'Health-data sharing',
}
