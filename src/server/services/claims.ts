import { z } from 'zod'

import type { CommonReason } from '../domain/reasons'
import { notImplemented, type Result } from '../domain/result'
import type { Actor } from '../domain/roles'

/** Source documents and Approved Claims per Brand (#1 stories 13-16). */

export type ClaimsReason =
  CommonReason | 'upload_too_large' | 'unsupported_file_type' | 'no_extractable_text' | 'page_out_of_range'

export const MAX_SOURCE_DOCUMENT_BYTES = 25 * 1024 * 1024

export const uploadSourceDocumentInput = z.object({
  brandId: z.string(),
  title: z.string().trim().min(1),
  kind: z.enum(['prescribing_information', 'study', 'safety_information', 'other']),
  file: z.instanceof(File),
})
export async function uploadSourceDocument(
  actor: Actor,
  input: z.infer<typeof uploadSourceDocumentInput>,
): Promise<Result<{ sourceDocumentId: string }, ClaimsReason>> {
  return notImplemented()
}

export const createApprovedClaimInput = z.object({
  brandId: z.string(),
  text: z.string().trim().min(1),
  sourceDocumentId: z.string(),
  sourcePage: z.number().int().positive(),
})
export async function createApprovedClaim(
  actor: Actor,
  input: z.infer<typeof createApprovedClaimInput>,
): Promise<Result<{ approvedClaimId: string }, ClaimsReason>> {
  return notImplemented()
}

export const retireApprovedClaimInput = z.object({ approvedClaimId: z.string() })
export async function retireApprovedClaim(
  actor: Actor,
  input: z.infer<typeof retireApprovedClaimInput>,
): Promise<Result<{ approvedClaimId: string }, ClaimsReason>> {
  return notImplemented()
}
