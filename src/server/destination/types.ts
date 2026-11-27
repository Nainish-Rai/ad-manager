/** The tracking pixels the scanner looks for in a Destination's page source (#1 story 40). */
export const PIXEL_VENDORS = ['meta', 'tiktok', 'google'] as const
export type PixelVendor = (typeof PIXEL_VENDORS)[number]

/** One pixel found in the page source, with the snippet that gave it away. */
export type TrackingPixel = { vendor: PixelVendor; evidence: string }

export type UnreachableReason =
  'invalid_url' | 'dns_failed' | 'connection_failed' | 'http_error' | 'too_many_redirects'

/** `forbidden` is a 401, 403 or 451; `robots` is our own robots.txt check; `private_address` guards our network. */
export type BlockedReason = 'forbidden' | 'robots' | 'private_address'

/** `js_only` is an HTML page with almost no visible text before scripts run; `not_html` is a PDF, image or similar. */
export type NoTextReason = 'js_only' | 'not_html'

/** Every reason a scan can leave a coverage gap. Each has copy in the `destination` message map. */
export type DestinationScanReason = UnreachableReason | BlockedReason | NoTextReason | 'timed_out'

type ReachedPage = {
  requestedUrl: string
  /** The URL whose content was scanned: the requested URL, or where its redirects ended. */
  finalUrl: string
  httpStatus: number
  /** Visible text, whitespace collapsed and capped at MAX_PAGE_TEXT_CHARS. */
  text: string
  /** The body was cut at MAX_PAGE_BYTES or the text at MAX_PAGE_TEXT_CHARS; the rest was not checked. */
  truncated: boolean
  pixels: readonly TrackingPixel[]
}

/**
 * The outcome of scanning one Destination. Every variant except `fetched` and `redirected` is a coverage gap:
 * it must never read as clean (#8).
 */
export type DestinationScan =
  | ({ status: 'fetched' } & ReachedPage)
  | ({ status: 'redirected'; redirects: readonly string[] } & ReachedPage)
  | {
      status: 'no_text'
      reason: NoTextReason
      requestedUrl: string
      finalUrl: string
      /** Pixels are still detected on a JS-only page; only its text is missing. */
      pixels: readonly TrackingPixel[]
    }
  | { status: 'unreachable'; reason: UnreachableReason; requestedUrl: string; httpStatus?: number }
  | { status: 'blocked'; reason: BlockedReason; requestedUrl: string; httpStatus?: number }
  | { status: 'timed_out'; requestedUrl: string; timeoutMs: number }
