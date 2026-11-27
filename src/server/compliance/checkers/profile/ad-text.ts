import type { CheckInput, FindingSpan } from '../../types'

/** One piece of text a Check reads, with where it came from so a Finding can point back at it. */
export type TextSource = { source: FindingSpan['source']; field: string; text: string }

/** The Ad Version's own copy: every field, then the text read from its image. */
export function adTextSources(input: CheckInput): TextSource[] {
  const fields = Object.entries(input.adVersion.fields).map(([field, text]) => ({
    source: 'ad_field' as const,
    field,
    text,
  }))
  const { imageText } = input.adVersion
  if (imageText.status !== 'read') return fields
  return [...fields, { source: 'image_text', field: 'image', text: imageText.text }]
}

/** A Finding about something the Ad lacks points at the end of its first field: where the text belongs. */
export function spanForMissingText(input: CheckInput): FindingSpan {
  const first = Object.entries(input.adVersion.fields)[0]
  if (!first) return { source: 'ad_field', field: '', start: 0, end: 0, text: '' }
  const [field, text] = first
  return { source: 'ad_field', field, start: text.length, end: text.length, text: '' }
}

export function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
