const AD_LABEL_CHARS = 80

/** How an Ad is named in a notification: its headline, else its first filled field. Same rule as the Radar. */
export function adLabel(fields: Record<string, string>): string {
  const values = Object.values(fields).filter((value) => typeof value === 'string' && value.trim())
  const label = (fields.headline ?? values[0] ?? 'Untitled Ad').trim() || 'Untitled Ad'
  return label.length > AD_LABEL_CHARS ? `${label.slice(0, AD_LABEL_CHARS - 1)}…` : label
}
