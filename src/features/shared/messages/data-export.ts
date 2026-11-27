import type { DataExportReason } from '@/server/services/data-export'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const dataExportMessages: Record<DataExportReason, UserMessage> = {
  ...commonMessages,
  forbidden_role: {
    title: 'Only an Admin can export the Organization’s data.',
    action: 'Ask an Admin to download the export for you.',
  },
  export_failed: { title: 'The export could not be created.', action: 'Try again.' },
}
