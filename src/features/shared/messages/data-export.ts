import type { DataExportReason } from '@/server/services/data-export'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const dataExportMessages: Record<DataExportReason, UserMessage> = {
  ...commonMessages,
  export_failed: { title: 'The export could not be created.', action: 'Try again.' },
}
