import { requireActor } from '@/server/auth'
import { downloadExport } from '@/server/services/exports'

/** Serves a ready export ZIP to members of its Organization while its Ad Version is still Approved. */
export async function GET(_request: Request, { params }: { params: Promise<{ exportId: string }> }) {
  const actor = await requireActor()
  if (!actor.ok) return new Response(null, { status: 401 })
  const { exportId } = await params
  const download = await downloadExport(actor.value, exportId)
  if (!download.ok) {
    return new Response(null, { status: download.reason === 'not_approved' ? 403 : 404 })
  }
  return new Response(Buffer.from(download.value.data), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${download.value.fileName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
