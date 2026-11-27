import type { CheckInput, CheckOptions } from '../compliance'
import { scanDestination, toCheckDestination } from '../destination'
import { checkModel, getCheckRuleSet } from '../rules'
import { getProductProfileForCheck } from './brands'
import { getClaimsForCheck } from './claims'
import { imageCheckInput } from './creatives'
import { recordDestinationScan } from './destination-scans'
import type { Channel } from './ads-fields'

export { checkModel } from '../rules'

/**
 * What the ads service hands the compliance engine for one Ad Version: the Organization's active Rules (#4),
 * the scanned Destination (#8), the Brand's Product Profile (#6) and its Approved Claims (#10). Private to the
 * ads service (#5) and the Rewrites service (#12), which re-checks candidates with the same input.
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
export async function getCheckRun(
  subject: CheckSubject,
  options: { destination: 'scan' | 'skip' },
): Promise<{ input: CheckInput; options: CheckOptions }> {
  const [ruleSet, productProfile, destination, image, claims] = await Promise.all([
    getCheckRuleSet(subject.organizationId),
    getProductProfile(subject.organizationId, subject.brandId),
    getDestination(subject, options.destination),
    imageCheckInput(subject.adVersion.imagePath),
    getClaimsForCheck({ organizationId: subject.organizationId }, { brandId: subject.brandId }),
  ])
  const input: CheckInput = {
    adVersion: {
      id: subject.adVersion.id,
      channel: subject.adVersion.channel,
      fields: subject.adVersion.fields,
      ...image,
    },
    destination,
    productProfile,
    ...ruleSet,
    claims: claims.claims,
  }
  return { input, options: { model: checkModel, claimSearch: claims.claimSearch } }
}

/** A full Check records the scan so the editor can show the Destination result (#8) after the Check. */
async function getDestination(
  subject: CheckSubject,
  mode: 'scan' | 'skip',
): Promise<CheckInput['destination']> {
  const url = subject.adVersion.destinationUrl
  if (!url || mode === 'skip') return { status: 'not_provided' }
  const scan = await scanDestination(url)
  await recordDestinationScan(subject, scan)
  return toCheckDestination(scan)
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
