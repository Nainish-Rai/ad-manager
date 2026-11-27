import type { CreativesReason } from '@/server/services/creatives'

import { lifecycleMessages } from './lifecycle'
import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const creativesMessages: Record<CreativesReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  upload_too_large: { title: 'That image is too large.', action: 'Upload an image under 10 MB.' },
  unsupported_file_type: { title: 'That file type is not supported.', action: 'Upload a PNG or JPEG.' },
}
