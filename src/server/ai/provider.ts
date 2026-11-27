import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { extractJsonMiddleware, extractReasoningMiddleware, wrapLanguageModel, type LanguageModel } from 'ai'

import { err, ok, type Result } from '../domain/result'
import { MINIMAX_BASE_URL, TASK_MODELS, type AiTask } from './models'

/**
 * The model for a task. The key is read from the environment on each call and passed straight to the
 * provider; it is never logged, returned or stored.
 */
export function modelFor(task: AiTask): Result<LanguageModel, 'ai_not_configured'> {
  const apiKey = process.env.MINIMAX_API_KEY
  if (!apiKey) return err('ai_not_configured')
  const minimax = createOpenAICompatible({
    name: 'minimax',
    baseURL: MINIMAX_BASE_URL,
    apiKey,
    // Sends the JSON schema as response_format; MiniMax may ignore it, see withSchemaInstruction.
    supportsStructuredOutputs: true,
  })
  return ok(
    wrapLanguageModel({
      model: minimax.chatModel(TASK_MODELS[task]),
      // MiniMax returns reasoning inline in <think> tags and may wrap JSON in code fences.
      middleware: [extractReasoningMiddleware({ tagName: 'think' }), extractJsonMiddleware()],
    }),
  )
}
