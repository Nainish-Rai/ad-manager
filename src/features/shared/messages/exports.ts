import type { ExportsReason } from '@/server/services/exports'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const exportsMessages: Record<ExportsReason, UserMessage> = {
  ...commonMessages,
  not_approved: {
    title: 'Only Approved Ad Versions can be exported.',
    action: 'Submit this Ad for Review first.',
  },
  export_failed: { title: 'The export could not be created.', action: 'Try again.' },
  re_review_unconfirmed: {
    title: 'This Ad needs re-review.',
    action: 'A Rule Pack changed after it was approved. Confirm the warning to export it anyway.',
  },
  not_supported: {
    title: 'Publishing straight to the ad platform is not available yet.',
    action: 'Download the ZIP and upload the CSV in Meta Ads Manager or Google Ads Editor.',
  },
}
