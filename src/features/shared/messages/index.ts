import { accountMessages } from './account'
import { adminMessages } from './admin'
import { adsMessages } from './ads'
import { aiMessages } from './ai'
import { claimsMessages } from './claims'
import { commonMessages } from './common'
import { exportsMessages } from './exports'
import { lifecycleMessages } from './lifecycle'
import { onboardingMessages } from './onboarding'
import { radarMessages } from './radar'
import { reviewsMessages } from './reviews'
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
  onboarding: onboardingMessages,
  claims: claimsMessages,
  studio: studioMessages,
  ads: adsMessages,
  reviews: reviewsMessages,
  exports: exportsMessages,
  radar: radarMessages,
  admin: adminMessages,
} as const

type Messages = typeof messages
export type MessageArea = keyof Messages

/** The copy for a Reason in an area. Only Reasons that area returns type-check. */
export function messageFor<A extends MessageArea>(area: A, reason: keyof Messages[A]): UserMessage {
  return messages[area][reason] as UserMessage
}
