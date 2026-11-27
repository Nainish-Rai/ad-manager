import { requireActor } from '@/server/auth'
import { getCreativeImage } from '@/server/services/creatives'

/** Serves an image creative to members of the Organization that uploaded it. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const actor = await requireActor()
  if (!actor.ok) return new Response(null, { status: 401 })
  const { path } = await params
  const image = await getCreativeImage(actor.value, { path: ['creatives', ...path].join('/') })
  if (!image.ok) return new Response(null, { status: 404 })
  return new Response(Buffer.from(image.value.data), {
    headers: {
      'Content-Type': image.value.mediaType,
      // Stored images never change: a replacement gets a new path.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
