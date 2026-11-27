import type { RadarReason } from '@/server/services/radar'

import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const radarMessages: Record<RadarReason, UserMessage> = {
  ...commonMessages,
  ...aiMessages,
  source_unreachable: {
    title: 'A regulatory source could not be reached.',
    action: 'It will be retried on the next run.',
  },
  source_format_changed: {
    title: 'A regulatory source changed its format.',
    action: 'Our team has been notified; updates from it are paused.',
  },
  ingest_already_running: {
    title: 'An ingest is already running.',
    action: 'Its progress shows on the Radar; new updates appear when it finishes.',
  },
}
