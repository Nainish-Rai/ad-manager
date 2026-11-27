/**
 * The copy fields of each channel and their character limits (#1 stories 22-23). Pure: the editor imports
 * this for its counters and the ads service applies the same limits on submit, so they can never disagree.
 */

export type Channel = 'meta' | 'google_search'

/** Quick Check runs this long after typing pauses (#1 story 26). */
export const QUICK_CHECK_DEBOUNCE_MS = 1500

export type AdFields = Record<string, string>

export type FieldSpec = { key: string; label: string; limit: number; multiline: boolean }

/** A group of repeatable fields, such as a responsive search ad's headlines. */
export type FieldGroup = {
  key: string
  label: string
  fields: readonly FieldSpec[]
  /** How many must be filled before the Ad can be submitted. */
  required: number
  /** How many the editor shows before the Marketer adds more. */
  initiallyShown: number
}

/** Meta static image ad: the limits are where Meta truncates in the feed. */
export const META_PRIMARY_TEXT_LIMIT = 125
export const META_HEADLINE_LIMIT = 40
export const META_DESCRIPTION_LIMIT = 30

/** Google responsive search ad: hard limits enforced by Google Ads. */
export const GOOGLE_HEADLINE_LIMIT = 30
export const GOOGLE_DESCRIPTION_LIMIT = 90
export const GOOGLE_MAX_HEADLINES = 15
export const GOOGLE_MIN_HEADLINES = 3
export const GOOGLE_MAX_DESCRIPTIONS = 4
export const GOOGLE_MIN_DESCRIPTIONS = 2

function single(key: string, label: string, limit: number, multiline: boolean): FieldGroup {
  return { key, label, fields: [{ key, label, limit, multiline }], required: 1, initiallyShown: 1 }
}

function optional(group: FieldGroup): FieldGroup {
  return { ...group, required: 0 }
}

function repeated(
  key: string,
  label: string,
  limit: number,
  bounds: { min: number; max: number },
  multiline: boolean,
): FieldGroup {
  const fields = Array.from({ length: bounds.max }, (_, index) => ({
    key: `${key}${index + 1}`,
    label: `${label} ${index + 1}`,
    limit,
    multiline,
  }))
  return { key, label: `${label}s`, fields, required: bounds.min, initiallyShown: bounds.min }
}

export const CHANNEL_FIELDS: Record<Channel, readonly FieldGroup[]> = {
  meta: [
    single('primaryText', 'Primary text', META_PRIMARY_TEXT_LIMIT, true),
    single('headline', 'Headline', META_HEADLINE_LIMIT, false),
    optional(single('description', 'Description', META_DESCRIPTION_LIMIT, false)),
  ],
  google_search: [
    repeated(
      'headline',
      'Headline',
      GOOGLE_HEADLINE_LIMIT,
      { min: GOOGLE_MIN_HEADLINES, max: GOOGLE_MAX_HEADLINES },
      false,
    ),
    repeated(
      'description',
      'Description',
      GOOGLE_DESCRIPTION_LIMIT,
      { min: GOOGLE_MIN_DESCRIPTIONS, max: GOOGLE_MAX_DESCRIPTIONS },
      true,
    ),
  ],
}

export const CHANNEL_LABELS: Record<Channel, string> = {
  meta: 'Meta static image ad',
  google_search: 'Google responsive search ad',
}

export function fieldSpecsFor(channel: Channel): FieldSpec[] {
  return CHANNEL_FIELDS[channel].flatMap((group) => group.fields)
}

export function fieldLabel(channel: Channel, key: string): string {
  return fieldSpecsFor(channel).find((spec) => spec.key === key)?.label ?? key
}

/** Keeps only the channel's own fields and drops empty ones, so stored Ad Versions stay clean. */
export function normalizeFields(channel: Channel, fields: AdFields): AdFields {
  const entries = fieldSpecsFor(channel)
    .map((spec) => [spec.key, (fields[spec.key] ?? '').trim()] as const)
    .filter(([, value]) => value.length > 0)
  return Object.fromEntries(entries)
}

export function fieldsOverLimit(channel: Channel, fields: AdFields): string[] {
  return fieldSpecsFor(channel)
    .filter((spec) => (fields[spec.key] ?? '').length > spec.limit)
    .map((spec) => spec.key)
}

/** Groups that have fewer filled fields than they require, by group key. */
export function groupsMissingFields(channel: Channel, fields: AdFields): string[] {
  return CHANNEL_FIELDS[channel]
    .filter((group) => group.fields.filter((spec) => (fields[spec.key] ?? '').trim()).length < group.required)
    .map((group) => group.key)
}

/** What an Ad is called in lists and headings: its first headline, else its primary text. */
export function adTitle(fields: AdFields): string {
  return fields.headline || fields.headline1 || fields.primaryText || 'Untitled Ad'
}
