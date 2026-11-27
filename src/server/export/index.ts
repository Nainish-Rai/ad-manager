import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { zipSync, type Zippable } from 'fflate'

import { approvalCertificate } from './certificate'
import { bulkUploadCsv } from './csv'
import type { ApprovedAdVersion } from './types'

/**
 * Export of one Approved Ad Version as a ZIP: the creative, the platform's bulk-upload CSV and the approval
 * certificate PDF. Bundles are kept on local disk next to the uploads (#1: local filesystem) so the
 * download can be served after generation, and are named only by their export id.
 */

export type { ApprovedAdVersion, ExportFinding, ExportImage } from './types'

const DEFAULT_UPLOADS_DIR = 'data/uploads'

/** `exports/<organizationId>/<exportId>.zip`: the only shape a stored bundle path can take. */
const STORED_BUNDLE = /^exports\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.zip$/

/** Builds the ZIP and stores it; returns the stored path for the exports row. */
export async function createExportBundle(
  approved: ApprovedAdVersion,
  organizationId: string,
): Promise<string> {
  const files: Zippable = {}
  const csv = bulkUploadCsv(approved)
  files[csv.name] = csv.data
  const certificate = await approvalCertificate(approved)
  files[certificate.name] = certificate.data
  const { image } = approved.version
  if (image.status === 'attached') files[`creatives/${image.fileName}`] = image.data
  const zip = zipSync(files, { level: 6, mtime: approved.generatedAt })
  const stored = `exports/${organizationId}/${approved.exportId}.zip`
  await mkdir(/* turbopackIgnore: true */ path.dirname(absolutePath(stored)), { recursive: true })
  await writeFile(/* turbopackIgnore: true */ absolutePath(stored), zip)
  return stored
}

export async function getExportBundle(stored: string): Promise<Uint8Array | undefined> {
  if (!STORED_BUNDLE.test(stored)) return undefined
  try {
    return new Uint8Array(await readFile(/* turbopackIgnore: true */ absolutePath(stored)))
  } catch {
    return undefined
  }
}

/** What the browser saves the ZIP as. */
export function bundleFileName(name: { brandName: string; title: string; versionNumber: number }): string {
  const slug = `${name.brandName}-${name.title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
  return `${slug || 'ad'}-v${name.versionNumber}.zip`
}

function absolutePath(stored: string): string {
  return path.resolve(process.env.UPLOADS_DIR || DEFAULT_UPLOADS_DIR, stored)
}
