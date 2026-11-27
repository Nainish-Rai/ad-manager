import { generateText, Output, streamText as streamModelText } from 'ai'
import { toJSONSchema, type ZodType } from 'zod'

import { err, ok, type Result } from '../domain/result'
import { reasonForError, type AiReason } from './errors'
import { AI_MAX_RETRIES, AI_TIMEOUT_MS, type AiTask } from './models'
import { modelFor } from './provider'

export type { AiReason } from './errors'
export type { AiTask } from './models'

/** An image sent with the prompt. The task's model must accept image input (see TASK_MODELS). */
export type AiImage = { data: Uint8Array; mediaType: 'image/png' | 'image/jpeg' }

export type AiInput = { system: string; prompt: string; image?: AiImage }

/** Generate an object that matches `schema`. Model output is validated; a mismatch is `ai_invalid_output`. */
export async function generateStructured<T>(
  task: AiTask,
  schema: ZodType<T>,
  input: AiInput,
): Promise<Result<T, AiReason>> {
  const model = modelFor(task)
  if (!model.ok) return model
  try {
    const result = await generateText({
      model: model.value,
      system: withSchemaInstruction(input.system, schema),
      ...promptFor(input),
      output: Output.object({ schema }),
      maxRetries: AI_MAX_RETRIES,
      abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS[task]),
    })
    return ok(result.output as T)
  } catch (error) {
    return err(reasonForError(error))
  }
}

/** A plain prompt, or one user message carrying the prompt and the image. */
function promptFor(input: AiInput) {
  if (!input.image) return { prompt: input.prompt }
  const { data, mediaType } = input.image
  return {
    messages: [
      {
        role: 'user' as const,
        content: [
          { type: 'text' as const, text: input.prompt },
          { type: 'file' as const, data, mediaType },
        ],
      },
    ],
  }
}

/** MiniMax ignores the JSON-schema response format, so the schema also goes in the system prompt. */
function withSchemaInstruction(system: string, schema: ZodType): string {
  return `${system}\n\nRespond with only a JSON object that matches this JSON Schema:\n${JSON.stringify(toJSONSchema(schema))}`
}

export type TextStreamChunk = { type: 'text'; text: string } | { type: 'error'; reason: AiReason }

/** Stream text for a task. Errors arrive as a final `error` chunk instead of a thrown exception. */
export function streamText(task: AiTask, input: AiInput): Result<AsyncIterable<TextStreamChunk>, AiReason> {
  const model = modelFor(task)
  if (!model.ok) return model
  const result = streamModelText({
    model: model.value,
    system: input.system,
    ...promptFor(input),
    maxRetries: AI_MAX_RETRIES,
    abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS[task]),
    // The SDK logs stream errors by default; errors carry request details, so translate them instead.
    onError: () => {},
  })
  return ok(toChunks(result.fullStream))
}

async function* toChunks(
  parts: AsyncIterable<{ type: string; text?: string; error?: unknown }>,
): AsyncIterable<TextStreamChunk> {
  try {
    for await (const part of parts) {
      if (part.type === 'text-delta' && part.text) yield { type: 'text', text: part.text }
      if (part.type === 'error') {
        yield { type: 'error', reason: reasonForError(part.error) }
        return
      }
    }
  } catch (error) {
    yield { type: 'error', reason: reasonForError(error) }
  }
}
