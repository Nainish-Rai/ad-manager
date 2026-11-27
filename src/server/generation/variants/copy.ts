import { z, type ZodType } from 'zod'

/**
 * The shape of one Variant's copy for the model, built from the channel's field groups so the model answers
 * per group (one primary text, several Google headlines) and the result maps back onto Ad fields.
 */

export type VariantFieldGroup = {
  key: string
  label: string
  fields: readonly { key: string; label: string; limit: number }[]
  /** How many fields of the group must be filled. */
  required: number
}

export type VariantFields = Record<string, string>

type GroupCopy = Record<string, string | string[]>

/** One string for a single field, a list for a repeated group. No optional or nullable fields: MiniMax rejects them. */
export function copySchema(groups: readonly VariantFieldGroup[]): ZodType<{ variants: GroupCopy[] }> {
  const shape = Object.fromEntries(
    groups.map((group) => [group.key, isRepeated(group) ? z.array(z.string()) : z.string()]),
  )
  return z.object({ variants: z.array(z.object(shape)) }) as unknown as ZodType<{ variants: GroupCopy[] }>
}

/** What the model must write, with each group's limits, for the prompt. */
export function describeGroups(groups: readonly VariantFieldGroup[]): string {
  return groups
    .map((group) => {
      const limit = group.fields[0]?.limit ?? 0
      if (!isRepeated(group)) {
        const need = group.required > 0 ? 'required' : 'optional, may be ""'
        return `- "${group.key}" (${group.label}): one string, at most ${limit} characters, ${need}.`
      }
      return `- "${group.key}" (${group.label}): a list of ${group.required} to ${group.fields.length} strings, each at most ${limit} characters.`
    })
    .join('\n')
}

/**
 * Maps the model's copy onto Ad fields. Entries over their limit are dropped from a repeated group; a
 * candidate whose single field is over its limit, or that fills fewer fields than a group requires, is unusable.
 */
export function toFields(groups: readonly VariantFieldGroup[], copy: GroupCopy): VariantFields | undefined {
  const fields: VariantFields = {}
  for (const group of groups) {
    const value = copy[group.key]
    const texts = (Array.isArray(value) ? value : [value ?? '']).map((text) => text.trim())
    const limit = group.fields[0]?.limit ?? 0
    if (!isRepeated(group) && (texts[0]?.length ?? 0) > limit) return undefined
    const usable = [...new Set(texts.filter((text) => text.length > 0 && text.length <= limit))]
    if (usable.length < group.required) return undefined
    group.fields.forEach((field, index) => {
      const text = usable[index]
      if (text) fields[field.key] = text
    })
  }
  return fields
}

/** The copy as the model sees it again when revising: grouped the same way it wrote it. */
export function toCopy(groups: readonly VariantFieldGroup[], fields: VariantFields): GroupCopy {
  return Object.fromEntries(
    groups.map((group) => {
      const texts = group.fields.map((field) => fields[field.key] ?? '').filter((text) => text.length > 0)
      return [group.key, isRepeated(group) ? texts : (texts[0] ?? '')]
    }),
  )
}

function isRepeated(group: VariantFieldGroup): boolean {
  return group.fields.length > 1
}
