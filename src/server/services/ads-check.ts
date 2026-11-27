import type { CheckInput } from '../compliance'
import { scanDestination, toCheckDestination } from '../destination'
import { getCheckRuleSet } from '../rules'
import { getProductProfileForCheck } from './brands'
import { imageCheckInput } from './creatives'
import type { Channel } from './ads-fields'

export { checkModel } from '../rules'

/**
 * What the ads service hands the compliance engine for one Ad Version: the Organization's active Rules (#4),
 * the scanned Destination (#8) and the Brand's Product Profile. Private to the ads service (#5).
 */

export type CheckSubject = {
  organizationId: string
  brandId: string
  adVersion: {
    id: string
    channel: Channel
    fields: Record<string, string>
    imagePath: string | null
    destinationUrl: string | null
  }
}

/**
 * The full Check scans the Destination; a Quick Check skips it (`destination: 'skip'`) so it answers while
 * the Marketer types. Both read the image creative (#9), whose reading is cached per image.
 */
export async function getCheckInput(
  subject: CheckSubject,
  options: { destination: 'scan' | 'skip' },
): Promise<CheckInput> {
  const [ruleSet, productProfile, destination, image] = await Promise.all([
    getCheckRuleSet(subject.organizationId),
    getProductProfile(subject.organizationId, subject.brandId),
    getDestination(subject.adVersion.destinationUrl, options.destination),
    imageCheckInput(subject.adVersion.imagePath),
  ])
  return {
    adVersion: {
      id: subject.adVersion.id,
      channel: subject.adVersion.channel,
      fields: subject.adVersion.fields,
      ...image,
    },
    destination,
    productProfile,
    ...ruleSet,
  }
}

async function getDestination(url: string | null, mode: 'scan' | 'skip'): Promise<CheckInput['destination']> {
  if (!url || mode === 'skip') return { status: 'not_provided' }
  return toCheckDestination(await scanDestination(url))
}

/** The Brand's Product Profile from #6. A Brand that vanished mid-Check is an infrastructure failure. */
async function getProductProfile(
  organizationId: string,
  brandId: string,
): Promise<CheckInput['productProfile']> {
  const profile = await getProductProfileForCheck({ organizationId }, { brandId })
  if (!profile.ok) throw new Error(`No Product Profile for Brand ${brandId}: ${profile.reason}`)
  return { facts: profile.value.facts, missing: profile.value.missing }
}
