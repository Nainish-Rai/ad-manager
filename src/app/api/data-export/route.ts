import type { DataExportReason } from '@/server/services/data-export'
import { exportOrganizationData, exportOrganizationDataInput } from '@/server/services/data-export'
import { requireActor } from '@/server/auth'

/** Downloads one dataset of the Organization's data as a file. Failures answer with the Reason as JSON. */
export async function GET(request: Request) {
  const query = Object.fromEntries(new URL(request.url).searchParams)
  const parsed = exportOrganizationDataInput.safeParse(query)
  if (!parsed.success) return failure('invalid_input')
  const actor = await requireActor()
  if (!actor.ok) return failure(actor.reason)
  const file = await exportOrganizationData(actor.value, parsed.data)
  if (!file.ok) return failure(file.reason)
  return new Response(file.value.body, {
    headers: {
      'Content-Type': file.value.mediaType,
      'Content-Disposition': `attachment; filename="${file.value.fileName}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Export-Id': file.value.exportId,
    },
  })
}

function failure(reason: DataExportReason): Response {
  return Response.json({ reason }, { status: statusFor(reason) })
}

function statusFor(reason: DataExportReason): number {
  switch (reason) {
    case 'unauthenticated':
    case 'session_expired':
      return 401
    case 'no_organization':
    case 'forbidden_role':
    case 'not_operator':
      return 403
    case 'invalid_input':
      return 400
    case 'not_found':
      return 404
    case 'stale_version':
      return 409
    case 'not_implemented':
    case 'export_failed':
      return 500
  }
}
