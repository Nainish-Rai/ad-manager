import type { ProductProfileFact, ProfileCheckerId } from '@/server/services/brands'

/** Product Profile fact labels, as the profile form and the skipped-checks list name them. */
export const factLabels: Record<ProductProfileFact, string> = {
  prescription: 'Prescription',
  compounded: 'Compounded',
  compoundingPharmacy: 'Compounding pharmacy',
  activeIngredient: 'Active ingredient',
  relatedBrandNameDrug: 'Related brand-name drug',
  certificationStatus: 'LegitScript and Google certification',
  requiredDisclosures: 'Required disclosures',
  safetyInformation: 'Safety information',
}

/** What each profile-dependent check looks for, in words a Marketer reads in a skipped-checks list. */
export const profileCheckLabels: Record<ProfileCheckerId, string> = {
  'profile.compounded_sameness': 'Compounded product implied to be the same as a brand-name drug',
  'profile.compounded_disclosure': 'Compounded product missing the "not FDA-approved" disclosure',
  'profile.prescription_certification': 'Prescription Ad without LegitScript or Google certification on file',
}

export function listFacts(facts: readonly ProductProfileFact[]): string {
  return facts.map((fact) => factLabels[fact]).join(', ')
}
