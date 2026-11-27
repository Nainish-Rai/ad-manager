import type { SourceDocumentSummary } from '@/server/services/claims'

export const SOURCE_DOCUMENT_KIND_LABELS: Record<SourceDocumentSummary['kind'], string> = {
  prescribing_information: 'Prescribing information',
  study: 'Study',
  safety_information: 'Safety information',
  other: 'Other',
}
