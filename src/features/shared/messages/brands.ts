import type { BrandsReason } from '@/server/services/brands'

import { commonMessages } from './common'
import type { UserMessage } from './types'

export const brandsMessages: Record<BrandsReason, UserMessage> = {
  ...commonMessages,
  stale_version: {
    title: 'Someone changed this Product Profile since you opened it.',
    action: 'Reload to see the latest facts, then try again.',
  },
  brand_name_taken: { title: 'A Brand with that name exists.', action: 'Choose another name.' },
  profile_incomplete: {
    title: 'The Product Profile is missing facts.',
    action: 'Fill in the facts listed as missing, then confirm.',
  },
}
