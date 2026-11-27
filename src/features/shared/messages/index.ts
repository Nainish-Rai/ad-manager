import { accountMessages } from './account'
import { adsMessages } from './ads'
import { aiMessages } from './ai'
import { brandsMessages } from './brands'
import { claimsMessages } from './claims'
import { commonMessages } from './common'
import { coverageMessages } from './coverage'
import { creativesMessages } from './creatives'
import { dataExportMessages } from './data-export'
import { destinationMessages } from './destination'
import { evalsMessages } from './evals'
import { exportsMessages } from './exports'
import { findingsMessages } from './findings'
import { lifecycleMessages } from './lifecycle'
import { notificationsMessages } from './notifications'
import { onboardingMessages } from './onboarding'
import { performanceMessages } from './performance'
import { precedentsMessages } from './precedents'
import { radarMessages } from './radar'
import { reviewsMessages } from './reviews'
import { rewritesMessages } from './rewrites'
import { rulesMessages } from './rules'
import { settingsMessages } from './settings'
import { studioMessages } from './studio'
import type { UserMessage } from './types'

export type { UserMessage } from './types'

/** Message map index. Append-only: one import and one line per area. */
export const messages = {
  common: commonMessages,
  account: accountMessages,
  lifecycle: lifecycleMessages,
  ai: aiMessages,
  settings: settingsMessages,
  brands: brandsMessages,
  onboarding: onboardingMessages,
  claims: claimsMessages,
  studio: studioMessages,
  ads: adsMessages,
  creatives: creativesMessages,
  rewrites: rewritesMessages,
  findings: findingsMessages,
  reviews: reviewsMessages,
  exports: exportsMessages,
  dataExport: dataExportMessages,
  performance: performanceMessages,
  radar: radarMessages,
  rules: rulesMessages,
  destination: destinationMessages,
  coverage: coverageMessages,
  precedents: precedentsMessages,
  evals: evalsMessages,
  notifications: notificationsMessages,
} as const

type Messages = typeof messages
export type MessageArea = keyof Messages

/** The copy for a Reason in an area. Only Reasons that area returns type-check. */
export function messageFor<A extends MessageArea>(area: A, reason: keyof Messages[A]): UserMessage {
  return messages[area][reason] as UserMessage
}
