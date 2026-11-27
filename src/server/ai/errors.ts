import {
  APICallError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  RetryError,
  TypeValidationError,
  JSONParseError,
} from 'ai'

export type AiReason =
  | 'ai_not_configured'
  | 'ai_auth_failed'
  | 'ai_rate_limited'
  | 'ai_timeout'
  | 'ai_unavailable'
  | 'ai_invalid_output'

/** Translate a provider error to a domain Reason. Never logs: errors can carry request details. */
export function reasonForError(error: unknown): AiReason {
  if (RetryError.isInstance(error)) return reasonForError(error.lastError)
  if (isTimeout(error)) return 'ai_timeout'
  if (APICallError.isInstance(error)) return reasonForStatus(error.statusCode)
  if (isInvalidOutput(error)) return 'ai_invalid_output'
  return 'ai_unavailable'
}

function reasonForStatus(statusCode: number | undefined): AiReason {
  if (statusCode === 401 || statusCode === 403) return 'ai_auth_failed'
  if (statusCode === 429) return 'ai_rate_limited'
  if (statusCode === 408) return 'ai_timeout'
  return 'ai_unavailable'
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
}

function isInvalidOutput(error: unknown): boolean {
  return (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    TypeValidationError.isInstance(error) ||
    JSONParseError.isInstance(error)
  )
}
