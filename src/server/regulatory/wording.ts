/**
 * Which Ads a Regulatory Update may affect: an Ad is listed when its text contains wording the update targets
 * (an AI key phrase, a Precedent's quoted claim or a phrase the update quotes), or shares a run of
 * consecutive content words with the update's text. Pure, so the Radar can match at read time.
 */

/** A shared run this long is wording, not coincidence ("same active ingredient as", "lose weight fast"). */
const SHINGLE_WORDS = 5
const MIN_CONTENT_WORDS_PER_SHINGLE = 3
/** Shorter phrases ("FDA", "safe") would match almost every Ad. */
const MIN_PHRASE_WORDS = 2
const MIN_PHRASE_CHARS = 8
const MAX_QUOTED_CHARS = 200

const STOPWORDS = new Set(
  'a an and are as at be but by for from has have in into is it its of on or our that the their this to was were will with you your we us not no can may'.split(
    ' ',
  ),
)

export type UpdateWording = {
  title: string
  text: string
  keyPhrases: string[]
  quotes: string[]
}

export type AdText = { adId: string; text: string }

export type AffectedAd = { adId: string; matched: string }

export function matchAffectedAds(update: UpdateWording, ads: AdText[]): AffectedAd[] {
  const phrases = targetedPhrases(update)
  const updateShingles = shingles(normalize(`${update.title} ${update.text}`))
  return ads.flatMap((ad) => {
    const adText = normalize(ad.text)
    const phrase = phrases.find((candidate) => containsPhrase(adText, candidate.normalized))
    if (phrase) return [{ adId: ad.adId, matched: phrase.original }]
    const shingle = [...shingles(adText)].find((candidate) => updateShingles.has(candidate))
    return shingle ? [{ adId: ad.adId, matched: shingle }] : []
  })
}

/** Lowercase words separated by single spaces: "Doctor-trusted™" and "doctor trusted" compare equal. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function contentWords(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
}

type Phrase = { original: string; normalized: string }

function targetedPhrases(update: UpdateWording): Phrase[] {
  const candidates = [
    ...update.keyPhrases,
    ...update.quotes,
    ...quotedPhrases(`${update.title} ${update.text}`),
  ]
  const phrases = candidates
    .map((original) => ({ original: original.trim(), normalized: normalize(original) }))
    .filter(({ normalized }) => isDistinctive(normalized))
  return [...new Map(phrases.map((phrase) => [phrase.normalized, phrase])).values()]
}

function isDistinctive(phrase: string): boolean {
  const words = phrase.split(' ').filter(Boolean)
  return (
    words.length >= MIN_PHRASE_WORDS &&
    phrase.length >= MIN_PHRASE_CHARS &&
    words.some((word) => !STOPWORDS.has(word))
  )
}

/** Text inside straight or curly double quotes, which is how letters and releases cite ad wording. */
function quotedPhrases(text: string): string[] {
  return [...text.matchAll(/["“]([^"“”]{2,})["”]/g)]
    .map((match) => match[1]!)
    .filter((quote) => quote.length <= MAX_QUOTED_CHARS)
}

function containsPhrase(haystack: string, phrase: string): boolean {
  return ` ${haystack} `.includes(` ${phrase} `)
}

function shingles(normalized: string): Set<string> {
  const words = normalized.split(' ').filter(Boolean)
  const result = new Set<string>()
  for (let start = 0; start + SHINGLE_WORDS <= words.length; start++) {
    const window = words.slice(start, start + SHINGLE_WORDS)
    if (window.filter((word) => !STOPWORDS.has(word)).length >= MIN_CONTENT_WORDS_PER_SHINGLE) {
      result.add(window.join(' '))
    }
  }
  return result
}
