import { Notice } from '../../shared/notice'
import type { AppliedRewrite } from './after-rewrite'

/** Shown on the Ad Version a Rewrite created: what changed and that the Quick Check re-ran on it. */
export function RewriteAppliedNotice({
  rewrite,
  versionNumber,
}: {
  rewrite: AppliedRewrite
  versionNumber: number
}) {
  return (
    <Notice tone="info">
      <span className="font-medium">Rewrite applied.</span> “{rewrite.text}” replaced the flagged wording in
      Ad Version {versionNumber} (from {rewrite.versionNumberFrom}). The Quick Check re-ran on it; submit to
      run the full Check.
    </Notice>
  )
}
