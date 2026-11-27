/**
 * Which MiniMax model each AI task uses. Swapping a model is a one-line change here.
 * Model ids come from MiniMax's live list (GET /v1/models); M2 was retired in 2026.
 */
export const MINIMAX_BASE_URL = 'https://api.minimax.io/v1'

export const AI_TASKS = ['judge', 'generation', 'rewrite', 'extraction', 'summary', 'image_reading'] as const
export type AiTask = (typeof AI_TASKS)[number]

export const TASK_MODELS: Record<AiTask, string> = {
  judge: 'MiniMax-M3',
  generation: 'MiniMax-M3',
  rewrite: 'MiniMax-M3',
  extraction: 'MiniMax-M3',
  summary: 'MiniMax-M3.1-Flash',
  // Reads text and imagery in image creatives (#9). M3 accepts image_url parts on the chat API.
  image_reading: 'MiniMax-M3',
}

export const AI_TIMEOUT_MS: Record<AiTask, number> = {
  judge: 60_000,
  generation: 120_000,
  rewrite: 60_000,
  extraction: 90_000,
  summary: 60_000,
  image_reading: 90_000,
}

export const AI_MAX_RETRIES = 2
