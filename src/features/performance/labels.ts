import type { Channel } from '@/server/services/ads-fields'
import type {
  AngleKey,
  CostPerAction,
  Period,
  Rate,
  RankingSignal,
  UnmatchedRow,
} from '@/server/services/performance'

/** Why a CSV row was not counted, as the Marketer reads it in the unmatched rows list. */
export const UNMATCHED_OUTCOME_LABELS: Record<UnmatchedRow['outcome'], string> = {
  no_matching_ad: 'No Ad with this Ad ID or exported Ad name',
  ambiguous_ad: 'More than one Ad has this name; export with Ad ID to match it',
  wrong_platform: 'Matches an Ad for the other platform',
  invalid_row: 'Could not read this row',
}

/** Why a Variant ranks where it does before it has performance data. */
export const SIGNAL_LABELS: Record<RankingSignal, string> = {
  no_open_findings: 'No open Findings',
  findings_remain: 'Findings remain',
  short_headline: 'Headline shows in full on mobile',
  short_primary_text: 'Primary text reads at a glance',
  has_description: 'Has a description',
  full_headline_set: 'Ten or more headlines',
  all_descriptions: 'All four descriptions',
  distinct_headlines: 'Headlines are all different',
  repeated_headlines: 'Some headlines repeat',
  specific_number: 'Uses a specific number',
  speaks_to_reader: 'Speaks to the reader',
  clear_call_to_action: 'Clear call to action',
  asks_question: 'Asks a question',
}

export const PLATFORM_LABELS: Record<Channel, string> = { meta: 'Meta', google_search: 'Google Ads' }

export function angleLabel(angle: AngleKey): string {
  switch (angle.status) {
    case 'brief':
      return angle.angle
    case 'no_brief':
      return 'Written by hand (no Brief)'
  }
}

export function formatCtr(rate: Rate): string {
  switch (rate.status) {
    case 'measured':
      return `${(rate.value * 100).toFixed(2)}%`
    case 'no_impressions':
      return 'No impressions'
  }
}

export function formatCpa(cpa: CostPerAction): string {
  switch (cpa.status) {
    case 'measured':
      return formatMoney(cpa.cents)
    case 'no_conversions':
      return 'No conversions'
  }
}

export function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

export function formatPeriod(period: Period): string {
  switch (period.status) {
    case 'stated':
      return period.from === period.to ? period.from : `${period.from} to ${period.to}`
    case 'not_stated':
      return 'Period not stated in the CSV'
  }
}

export function formatDate(date: Date): string {
  return date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}
