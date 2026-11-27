import type { PixelVendor, TrackingPixel } from './types'

/** Signatures in raw page source. A pixel injected later by a tag manager is not visible here. */
const PIXEL_SIGNATURES: Record<PixelVendor, readonly RegExp[]> = {
  meta: [
    /connect\.facebook\.net\/[^"'\s]*fbevents\.js/i,
    /\bfbq\s*\(\s*['"]init['"]/,
    /facebook\.com\/tr\?/i,
  ],
  tiktok: [/analytics\.tiktok\.com/i, /\bttq\.(?:load|page|track)\s*\(/],
  google: [
    /googletagmanager\.com\/(?:gtag\/js|gtm\.js|ns\.html)/i,
    /\bgtag\s*\(\s*['"]config['"]/,
    /google-analytics\.com\/(?:analytics|ga)\.js/i,
    /googleadservices\.com\/pagead\/conversion/i,
  ],
}

const EVIDENCE_CONTEXT_CHARS = 40

/** One entry per vendor found, with the first matching snippet as evidence. */
export function detectPixels(html: string): TrackingPixel[] {
  return Object.entries(PIXEL_SIGNATURES).flatMap(([vendor, signatures]) => {
    const evidence = firstEvidence(html, signatures)
    return evidence === undefined ? [] : [{ vendor: vendor as PixelVendor, evidence }]
  })
}

function firstEvidence(html: string, signatures: readonly RegExp[]): string | undefined {
  for (const signature of signatures) {
    const match = signature.exec(html)
    if (match) return snippetAround(html, match.index, match[0].length)
  }
  return undefined
}

function snippetAround(html: string, index: number, length: number): string {
  const start = Math.max(0, index - EVIDENCE_CONTEXT_CHARS)
  const end = Math.min(html.length, index + length + EVIDENCE_CONTEXT_CHARS)
  return html.slice(start, end).replace(/\s+/g, ' ').trim()
}
