import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { EVAL_EXAMPLE_ORIGINS, EVAL_LABELS } from '../../db/schema'

/**
 * The two files the labeling flow keeps in `evals/labeling/`: the AI pre-labels (so a fresh database reuses them
 * instead of paying for the model again) and the reviewed export the eval harness reads.
 */

const LABELING_DIR = path.join(process.cwd(), 'evals/labeling')
export const PRELABELS_FILE = path.join(LABELING_DIR, 'prelabels.json')
export const EXPORT_FILE = path.join(LABELING_DIR, 'eval-set.json')

const prelabelSchema = z.object({
  dedupeKey: z.string(),
  origin: z.enum(EVAL_EXAMPLE_ORIGINS),
  counterpartOf: z.string(),
  text: z.string(),
  aiLabel: z.enum(EVAL_LABELS),
  aiViolationType: z.string(),
  aiSeverity: z.string(),
  aiLayer: z.string(),
  aiConfidence: z.number(),
  aiRationale: z.string(),
  aiModel: z.string(),
})
export type StoredPrelabel = z.infer<typeof prelabelSchema>

const prelabelsFileSchema = z.object({ generatedAt: z.string(), examples: z.array(prelabelSchema) })

/** Stored pre-labels by dedupe key; a missing or unreadable file is an empty map. */
export async function readStoredPrelabels(): Promise<Map<string, StoredPrelabel>> {
  try {
    const parsed = prelabelsFileSchema.safeParse(JSON.parse(await readFile(PRELABELS_FILE, 'utf8')))
    if (!parsed.success) return new Map()
    return new Map(parsed.data.examples.map((example) => [example.dedupeKey, example]))
  } catch {
    return new Map()
  }
}

export async function writeStoredPrelabels(examples: readonly StoredPrelabel[]): Promise<void> {
  await writeJson(PRELABELS_FILE, { generatedAt: new Date().toISOString(), examples })
}

export async function writeExport(contents: unknown): Promise<void> {
  await writeJson(EXPORT_FILE, contents)
}

async function writeJson(file: string, contents: unknown): Promise<void> {
  await mkdir(LABELING_DIR, { recursive: true })
  await writeFile(file, `${JSON.stringify(contents, null, 2)}\n`)
}
