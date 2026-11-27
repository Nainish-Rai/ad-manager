/** The whole scan, redirects and body included, must finish within this. */
export const SCAN_TIMEOUT_MS = 10_000
/** robots.txt gets a shorter budget; if it does not answer in time the page is scanned anyway. */
export const ROBOTS_TIMEOUT_MS = 3_000
/** Bytes of page body read; anything after is cut and the scan is marked truncated. */
export const MAX_PAGE_BYTES = 2_000_000
export const MAX_ROBOTS_BYTES = 200_000
export const MAX_REDIRECTS = 5
/** Below this much visible text the page is treated as JS-only: a coverage gap, not a clean page. */
export const MIN_VISIBLE_TEXT_CHARS = 120
/** Visible text handed to the checkers; keeps the LLM judge's prompt bounded. */
export const MAX_PAGE_TEXT_CHARS = 20_000

/** The token robots.txt rules match on, and the User-Agent we send. */
export const SCANNER_ROBOTS_TOKEN = 'admanagerbot'
export const SCANNER_USER_AGENT = 'Mozilla/5.0 (compatible; AdManagerBot/0.1; destination compliance check)'
