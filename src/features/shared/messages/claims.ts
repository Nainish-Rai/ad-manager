import type { ClaimsReason } from '@/server/services/claims'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const claimsMessages: Record<ClaimsReason, UserMessage> = {
  ...commonMessages,
  upload_too_large: { title: 'That file is too large.', action: 'Upload a file under 25 MB.' },
  unsupported_file_type: { title: 'That file type is not supported.', action: 'Upload a PDF.' },
  no_extractable_text: {
    title: 'We could not read text from that PDF.',
    action: 'Upload a text-based PDF, not a scan.',
  },
  page_out_of_range: { title: 'That page is not in the document.', action: 'Check the page number.' },
  unreadable_pdf: {
    title: 'That PDF could not be opened.',
    action: 'Check it opens on your computer, then upload it again.',
  },
  upload_failed: { title: 'The upload did not finish.', action: 'Try again; nothing was saved.' },
  embedding_unavailable: {
    title: 'We could not index this Claim for matching.',
    action: 'Try again in a moment; nothing was saved.',
  },
  approved_claim_retired: {
    title: 'That Approved Claim was already retired.',
    action: 'Refresh to see the current library.',
  },
  model_unavailable: {
    title: 'The AI could not check these Claims.',
    action: 'Try again shortly. If it keeps failing, ask your operator to check the MiniMax key.',
  },
  model_output_invalid: { title: 'The AI returned something we could not use.', action: 'Try again.' },
  checker_error: {
    title: 'Matching against Approved Claims failed.',
    action: 'Try again; if it keeps failing, contact support.',
  },
}
