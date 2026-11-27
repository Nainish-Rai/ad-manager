import type { FindingState } from '../domain/states'
import type { CheckVerdict, Layer, Severity, Verdict } from '../domain/verdict'
import type { AdFields, Channel } from '../services/ads-fields'

/**
 * Everything an export of one Approved Ad Version contains. The exports service gathers it in one read so
 * the CSV, the creatives and the approval certificate always describe the same Ad Version.
 */
export type ApprovedAdVersion = {
  exportId: string
  generatedAt: Date
  organizationName: string
  brandName: string
  ad: { id: string; channel: Channel; needsReReview: boolean }
  version: {
    id: string
    number: number
    title: string
    fields: AdFields
    destinationUrl: string | null
    authorName: string
    createdAt: Date
    image: ExportImage
  }
  check: ExportCheck
  /** Every Finding of the Check, dismissed and justified ones included, so the certificate hides nothing. */
  findings: readonly ExportFinding[]
  signature: ExportSignature
}

export type ExportImage =
  | { status: 'none' }
  | { status: 'attached'; fileName: string; data: Uint8Array }
  | { status: 'missing'; fileName: string }

export type ExportCheck =
  | { status: 'not_checked' }
  | {
      status: 'completed'
      checkId: string
      completedAt: Date
      overallVerdict: CheckVerdict
      verdicts: Record<Layer, Verdict>
      rulePackVersions: Readonly<Record<string, number>>
      judge: { status: 'not_called' } | { status: 'called'; model: string; promptHash: string }
    }

export type ExportFinding = {
  ruleId: string
  layer: Layer
  displaySeverity: Severity
  state: FindingState
  message: string
  citation: string
  spanText: string
  dismissal: { status: 'none' } | { status: 'dismissed'; reason: string; reviewerName: string; at: Date }
  justification: { status: 'none' } | { status: 'given'; text: string }
}

export type ExportSignature = {
  reviewId: string
  reviewerName: string
  reviewerEmail: string
  meaning: string
  signedAt: Date
  reauthenticatedAt: Date
}

/** One file of the ZIP. */
export type BundleFile = { name: string; data: Uint8Array }
