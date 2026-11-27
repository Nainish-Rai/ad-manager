import type { DestinationScanReason } from '@/server/destination'

import type { UserMessage } from './types'

/** Copy for every coverage gap a Destination scan can report. None of them means the page is clean. */
export const destinationMessages: Record<DestinationScanReason, UserMessage> = {
  invalid_url: {
    title: 'That is not a web address we can open.',
    action: 'Enter a full http:// or https:// URL.',
  },
  dns_failed: {
    title: 'We could not find that website.',
    action: 'Check the domain for typos, or wait until the site is live.',
  },
  connection_failed: {
    title: 'The website did not accept our connection.',
    action: 'Make sure the page is live, then scan again.',
  },
  http_error: {
    title: 'The website returned an error instead of the page.',
    action: 'Check that the URL opens in a browser, then scan again.',
  },
  too_many_redirects: {
    title: 'The page redirects too many times.',
    action: 'Use the final landing page URL instead.',
  },
  forbidden: {
    title: 'The website refused to show us the page.',
    action: 'Allow our scanner or paste the URL of a public page. The landing page was not checked.',
  },
  robots: {
    title: "The site's robots.txt asks scanners to stay away from this page.",
    action: 'Allow AdManagerBot in robots.txt to have the landing page checked.',
  },
  private_address: {
    title: 'That address points to a private network.',
    action: 'Use the public URL your Ad will link to.',
  },
  js_only: {
    title: 'The page shows no text until scripts run, so its text was not checked.',
    action: 'Review the landing page copy yourself, or serve its text in the HTML.',
  },
  not_html: {
    title: 'The Destination is not a web page, so its text was not checked.',
    action: 'Link the Ad to an HTML landing page.',
  },
  timed_out: {
    title: 'The page took too long to load.',
    action: 'Scan again; if it keeps timing out, the landing page was not checked.',
  },
}
