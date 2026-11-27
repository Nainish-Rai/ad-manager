import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { err, ok, type Result } from '../domain/result'

const PDF_MAGIC = '%PDF-'
export const PDF_MIME_TYPE = 'application/pdf'

export type PdfPages = { pages: string[] }

export type PdfReason = 'unsupported_file_type' | 'unreadable_pdf' | 'no_extractable_text'

/** The text of every page, in order. A PDF where no page has text (a scan) is `no_extractable_text`. */
export async function readPdfPages(bytes: Uint8Array): Promise<Result<PdfPages, PdfReason>> {
  if (!isPdf(bytes)) return err('unsupported_file_type')
  const pages = await extractPages(bytes)
  if (!pages.ok) return pages
  if (pages.value.every((page) => page.trim().length === 0)) return err('no_extractable_text')
  return ok({ pages: pages.value })
}

function isPdf(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, PDF_MAGIC.length)) === PDF_MAGIC
}

async function extractPages(bytes: Uint8Array): Promise<Result<string[], 'unreadable_pdf'>> {
  try {
    const { extractText, getDocumentProxy } = await import('unpdf')
    // pdf.js takes ownership of the buffer it reads, so it gets a copy.
    const document = await getDocumentProxy(bytes.slice())
    const { text } = await extractText(document, { mergePages: false })
    return ok(text.map((page) => page.replace(/[ \t]+/g, ' ').trim()))
  } catch {
    return err('unreadable_pdf')
  }
}

export type StoredFile = { organizationId: string; sourceDocumentId: string }

/**
 * Uploaded source documents live under data/uploads (gitignored), one folder per Organization.
 * The stored path is relative to the project root.
 */
export function sourceDocumentPath(file: StoredFile): string {
  return path.join('data', 'uploads', file.organizationId, `${file.sourceDocumentId}.pdf`)
}

export async function storeFile(file: StoredFile, bytes: Uint8Array): Promise<void> {
  await mkdir(path.join(process.cwd(), 'data', 'uploads', file.organizationId), { recursive: true })
  await writeFile(absolutePath(file), bytes)
}

export async function removeFile(file: StoredFile): Promise<void> {
  await rm(absolutePath(file), { force: true })
}

function absolutePath(file: StoredFile): string {
  return path.join(process.cwd(), 'data', 'uploads', file.organizationId, `${file.sourceDocumentId}.pdf`)
}
