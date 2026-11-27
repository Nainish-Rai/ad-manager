/** A word-level diff between two short texts (Ad copy fields), for the review screen. */

export type DiffPart = { kind: 'same' | 'added' | 'removed'; text: string }

/** Keeps whitespace as its own tokens so the diff re-joins into the original text. */
function tokens(text: string): string[] {
  return text.split(/(\s+)/).filter((token) => token.length > 0)
}

/** Longest-common-subsequence diff; Ad copy fields are short, so the quadratic table is fine. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = tokens(before)
  const b = tokens(after)
  const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i]![j] =
        a[i] === b[j] ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!)
    }
  }
  const parts: DiffPart[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(parts, 'same', a[i++]!)
      j++
    } else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) {
      push(parts, 'removed', a[i++]!)
    } else {
      push(parts, 'added', b[j++]!)
    }
  }
  while (i < a.length) push(parts, 'removed', a[i++]!)
  while (j < b.length) push(parts, 'added', b[j++]!)
  return parts
}

function push(parts: DiffPart[], kind: DiffPart['kind'], text: string) {
  const last = parts[parts.length - 1]
  if (last && last.kind === kind) last.text += text
  else parts.push({ kind, text })
}
