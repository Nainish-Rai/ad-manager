import type { QuickCheckState } from '../quick-check'

/**
 * Hands what applying a Rewrite produced to the editor of the new Ad Version. The editor remounts per Ad
 * Version, so the Quick Check result the apply re-ran is kept here, by the new Ad Version's id.
 */
export type AppliedRewrite = { text: string; versionNumberFrom: number; quickCheck: QuickCheckState }

const applied = new Map<string, AppliedRewrite>()

export function rememberAppliedRewrite(adVersionId: string, rewrite: AppliedRewrite): void {
  applied.set(adVersionId, rewrite)
}

export function appliedRewriteFor(adVersionId: string): AppliedRewrite | undefined {
  return applied.get(adVersionId)
}
