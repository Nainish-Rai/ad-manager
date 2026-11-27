import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { err, ok, type Result } from '../domain/result'
import { CREATIVE_MEDIA_TYPES, MAX_CREATIVE_BYTES } from './creatives-limits'

/**
 * Image creatives on local disk (#1: local filesystem for uploads). The directory is gitignored and set at
 * runtime, so file calls opt out of build tracing.
 */

const DEFAULT_UPLOADS_DIR = 'data/uploads'

export type CreativeMediaType = (typeof CREATIVE_MEDIA_TYPES)[number]

export type StoredImage = { path: string; data: Uint8Array; mediaType: CreativeMediaType }

const EXTENSIONS: Record<CreativeMediaType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' }

/** `creatives/<organizationId>/<uuid>.<ext>`: the only shape a stored path can take. */
const STORED_PATH = /^creatives\/([A-Za-z0-9_-]+)\/[0-9a-f-]{36}\.(png|jpg)$/

/** Validate by size and by the file's bytes (not its name or declared type), then write it. */
export async function storeCreativeImage(
  organizationId: string,
  file: File,
): Promise<Result<StoredImage, 'upload_too_large' | 'unsupported_file_type'>> {
  if (file.size > MAX_CREATIVE_BYTES) return err('upload_too_large')
  const data = new Uint8Array(await file.arrayBuffer())
  const mediaType = sniffMediaType(data)
  if (!mediaType) return err('unsupported_file_type')
  const stored = `creatives/${organizationId}/${crypto.randomUUID()}.${EXTENSIONS[mediaType]}`
  await mkdir(/* turbopackIgnore: true */ path.dirname(absolutePath(stored)), { recursive: true })
  await writeFile(/* turbopackIgnore: true */ absolutePath(stored), data)
  return ok({ path: stored, data, mediaType })
}

export async function getStoredImage(stored: string): Promise<Result<StoredImage, 'not_found'>> {
  const match = STORED_PATH.exec(stored)
  if (!match) return err('not_found')
  try {
    const data = new Uint8Array(await readFile(/* turbopackIgnore: true */ absolutePath(stored)))
    return ok({ path: stored, data, mediaType: match[2] === 'png' ? 'image/png' : 'image/jpeg' })
  } catch {
    return err('not_found')
  }
}

/** The Organization a stored path belongs to, so a member can only reach their own images. */
export function organizationOfStoredImage(stored: string): string | undefined {
  return STORED_PATH.exec(stored)?.[1]
}

export async function removeStoredImage(stored: string): Promise<void> {
  if (STORED_PATH.test(stored)) await rm(/* turbopackIgnore: true */ absolutePath(stored), { force: true })
}

/** A file next to the image, such as its cached reading. */
export function siblingPath(stored: string, suffix: string): string {
  return `${absolutePath(stored)}.${suffix}`
}

function absolutePath(stored: string): string {
  return path.resolve(process.env.UPLOADS_DIR || DEFAULT_UPLOADS_DIR, stored)
}

function sniffMediaType(data: Uint8Array): CreativeMediaType | undefined {
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  return undefined
}

function startsWith(data: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, i) => data[i] === byte)
}
