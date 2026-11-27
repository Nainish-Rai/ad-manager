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
}
