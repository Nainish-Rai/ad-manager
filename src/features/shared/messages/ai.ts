import type { AiReason } from '@/server/ai'

import type { UserMessage } from './types'

export const aiMessages: Record<AiReason, UserMessage> = {
  ai_not_configured: {
    title: 'AI is not set up on this server.',
    action: 'Ask your operator to set MINIMAX_API_KEY.',
  },
  ai_auth_failed: {
    title: 'The AI provider rejected our key.',
    action: 'Ask your operator to check the MiniMax key.',
  },
  ai_rate_limited: { title: 'The AI provider is busy.', action: 'Try again in a minute.' },
  ai_timeout: { title: 'The AI took too long to answer.', action: 'Try again.' },
  ai_unavailable: { title: 'The AI provider is unavailable.', action: 'Try again shortly.' },
  ai_invalid_output: { title: 'The AI returned something we could not use.', action: 'Try again.' },
}
