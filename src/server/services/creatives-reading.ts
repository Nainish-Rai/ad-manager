import { readFile, writeFile } from 'node:fs/promises'
import { z } from 'zod'

import { generateStructured, type AiReason } from '../ai'
import { TASK_MODELS } from '../ai/models'
import type { BeforeAfterReading, CheckInput } from '../compliance'
import { getStoredImage, siblingPath, type StoredImage } from './creatives-storage'

/**
 * What the vision model saw in an image creative: its text and whether it shows before/after imagery.
 * MiniMax-M3 reads images through the OpenAI-compatible API, so there is no local OCR fallback; when the
 * model is unavailable the reading says so and the Check reports a coverage gap.
 */
export type ImageReading =
  | { status: 'read'; text: string; textLegibility: TextLegibility; beforeAfter: BeforeAfter }
  | { status: 'unavailable'; reason: AiReason | 'image_missing' }

/** Every way an image can leave a coverage gap; each has copy in the creatives message map. */
export type ImageReadingGap = Extract<ImageReading, { status: 'unavailable' }>['reason'] | 'illegible'

type TextLegibility = 'no_text' | 'legible' | 'illegible'
type BeforeAfter = z.infer<typeof readingSchema>['beforeAfter']

const readingSchema = z.object({
  text: z.string(),
  textLegibility: z.enum(['no_text', 'legible', 'illegible']),
  beforeAfter: z.object({
    detected: z.boolean(),
    confidence: z.number().min(0).max(1),
    description: z.string(),
  }),
})

const SYSTEM = `You read image creatives for a healthcare ad compliance check.
Transcribe every piece of visible text exactly as written, in reading order, one line per text block.
Set textLegibility to "no_text" when the image has no text, "illegible" when text is present but you cannot read it reliably, otherwise "legible".
Decide whether the image shows before/after imagery: two or more panels, states or people contrasted to imply a result over time (for example body shape, skin, hair or teeth), with or without "before" and "after" labels.
Give your confidence from 0 to 1 and describe in one sentence what you saw.`

const PROMPT = 'Read this image creative.'

/** The reading for a stored image, cached next to it per model so repeated Checks don't re-read it. */
export async function readCreativeImage(stored: string): Promise<ImageReading> {
  const cached = await getCachedReading(stored)
  if (cached) return cached
  const image = await getStoredImage(stored)
  if (!image.ok) return { status: 'unavailable', reason: 'image_missing' }
  const reading = await readWithModel(image.value)
  if (reading.status === 'read') await cacheReading(stored, reading)
  return reading
}

/** The image part of a CheckInput for an Ad Version's image, reading the image if it wasn't read yet. */
export async function imageCheckInput(
  imagePath: string | null,
): Promise<Pick<CheckInput['adVersion'], 'imageText' | 'image'>> {
  if (!imagePath) return { imageText: { status: 'none' } }
  const reading = await readCreativeImage(imagePath)
  return {
    imageText: imageTextFor(reading),
    image: { path: imagePath, beforeAfter: beforeAfterFor(reading) },
  }
}

async function readWithModel(image: StoredImage): Promise<ImageReading> {
  const result = await generateStructured('image_reading', readingSchema, {
    system: SYSTEM,
    prompt: PROMPT,
    image: { data: image.data, mediaType: image.mediaType },
  })
  if (!result.ok) return { status: 'unavailable', reason: result.reason }
  return { status: 'read', ...result.value, text: result.value.text.trim() }
}

function imageTextFor(reading: ImageReading): CheckInput['adVersion']['imageText'] {
  if (reading.status === 'unavailable') return { status: 'unreadable' }
  switch (reading.textLegibility) {
    case 'illegible':
      return { status: 'unreadable' }
    case 'no_text':
      return { status: 'read', text: '' }
    case 'legible':
      return { status: 'read', text: reading.text }
  }
}

function beforeAfterFor(reading: ImageReading): BeforeAfterReading {
  if (reading.status === 'unavailable') {
    const reason = reading.reason === 'ai_invalid_output' ? 'model_output_invalid' : 'model_unavailable'
    return { status: 'unavailable', reason }
  }
  const { detected, confidence, description } = reading.beforeAfter
  return detected ? { status: 'detected', confidence, description } : { status: 'not_detected' }
}

const cachedReadingSchema = readingSchema.extend({ status: z.literal('read') })

function cachePath(stored: string): string {
  return siblingPath(stored, `reading.${TASK_MODELS.image_reading}.json`)
}

async function getCachedReading(stored: string): Promise<ImageReading | undefined> {
  try {
    const parsed = cachedReadingSchema.safeParse(
      JSON.parse(await readFile(/* turbopackIgnore: true */ cachePath(stored), 'utf8')),
    )
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

async function cacheReading(stored: string, reading: ImageReading): Promise<void> {
  await writeFile(/* turbopackIgnore: true */ cachePath(stored), JSON.stringify(reading))
}
