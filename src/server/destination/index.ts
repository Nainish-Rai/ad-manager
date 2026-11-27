import type { CheckInput } from '../compliance'
import type { DestinationScan, PixelVendor, TrackingPixel } from './types'

export { scanDestination } from './scan'
export { MAX_PAGE_BYTES, MAX_REDIRECTS, SCAN_TIMEOUT_MS } from './limits'
export type {
  BlockedReason,
  DestinationScan,
  DestinationScanReason,
  NoTextReason,
  PixelVendor,
  TrackingPixel,
  UnreachableReason,
} from './types'

/** The part of a scan the compliance engine reads. Redirected pages are checked at their final URL. */
export function toCheckDestination(scan: DestinationScan): CheckInput['destination'] {
  switch (scan.status) {
    case 'fetched':
    case 'redirected':
      return { status: 'scanned', url: scan.finalUrl, text: scan.text, pixels: vendorsOf(scan) }
    case 'no_text':
      return { status: 'no_text', url: scan.finalUrl, pixels: vendorsOf(scan) }
    case 'unreachable':
    case 'blocked':
    case 'timed_out':
      return { status: scan.status }
  }
}

function vendorsOf(scan: { pixels: readonly TrackingPixel[] }): PixelVendor[] {
  return scan.pixels.map((pixel) => pixel.vendor)
}
