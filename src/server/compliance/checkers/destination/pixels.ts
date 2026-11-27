import type { Checker, CheckerFindingDraft, CheckInput, CheckRule } from '../../types'

/** Rules opt in to this checker with `data: { check: 'tracking_pixel' }`. */
export const TRACKING_PIXEL_RULE_CHECK = 'tracking_pixel'

/** Used until a Rule Pack carries a tracking-pixel Rule, so the S3 hint never silently disappears. */
const FALLBACK_RULE = {
  id: 'builtin:ftc-health-breach-tracking-pixel',
  severity: 'S3',
  citation:
    'FTC Health Breach Notification Rule, 16 CFR Part 318 (amended 2024): sharing health data with ad platforms ' +
    'through tracking pixels without authorization is a breach of security.',
} as const

const PIXEL_CONFIDENCE = 0.9

const VENDOR_LABELS: Record<string, string> = {
  meta: 'Meta Pixel',
  tiktok: 'TikTok Pixel',
  google: 'Google tag (gtag / Tag Manager)',
}

/**
 * S3 health-data tracking risk for each Meta, TikTok or Google pixel on the Destination (#1 story 40). Runs on
 * JS-only pages too: only their text is missing, not their source.
 */
export const destinationPixelChecker: Checker = {
  id: 'destination-pixels',
  layer: 'regulatory',
  async run(input) {
    const pixels = pixelsOf(input.destination)
    if (pixels.status !== 'available') return { status: 'skipped', reason: pixels.reason }
    const rule = trackingPixelRule(input.rules)
    return { status: 'ran', findings: pixels.vendors.map((vendor) => findingFor(vendor, rule)) }
  },
}

type PixelsAvailability =
  | { status: 'available'; vendors: readonly string[] }
  | { status: 'unavailable'; reason: 'no_destination' | 'destination_unavailable' }

function pixelsOf(destination: CheckInput['destination']): PixelsAvailability {
  switch (destination.status) {
    case 'not_provided':
      return { status: 'unavailable', reason: 'no_destination' }
    case 'scanned':
      return { status: 'available', vendors: destination.pixels }
    case 'no_text':
      return 'pixels' in destination
        ? { status: 'available', vendors: destination.pixels }
        : { status: 'unavailable', reason: 'destination_unavailable' }
    case 'unreachable':
    case 'blocked':
    case 'timed_out':
      return { status: 'unavailable', reason: 'destination_unavailable' }
  }
}

type PixelRule = { id: string; severity: CheckRule['severity']; citation: string; layer?: CheckRule['layer'] }

function trackingPixelRule(rules: readonly CheckRule[]): PixelRule {
  const rule = rules.find((candidate) => candidate.data.check === TRACKING_PIXEL_RULE_CHECK)
  if (!rule) return FALLBACK_RULE
  return { id: rule.id, severity: rule.severity, citation: rule.citation.sourceText, layer: rule.layer }
}

function findingFor(vendor: string, rule: PixelRule): CheckerFindingDraft {
  const label = VENDOR_LABELS[vendor] ?? vendor
  return {
    ruleId: rule.id,
    layer: rule.layer,
    severity: rule.severity,
    confidence: PIXEL_CONFIDENCE,
    span: { source: 'destination', field: 'page_source', start: 0, end: 0, text: label },
    citation: rule.citation,
    message: `${label} on the Destination can send health data to an ad platform. Remove it or confirm a compliant setup.`,
  }
}
