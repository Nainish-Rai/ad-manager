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
}
