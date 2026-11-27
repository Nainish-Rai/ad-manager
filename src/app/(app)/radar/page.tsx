import { RadarScreen } from '@/features/radar/radar-screen'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getRadar, getRadarInput, RADAR_STALE_AFTER_MS, type RadarView } from '@/server/services/radar'

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const actor = await requireActor()
  if (!actor.ok) return <RadarScreen state={{ status: 'denied', message: messages.radar[actor.reason] }} />
  const filters = getRadarInput.parse(await searchParams)
  const view = await getRadar(actor.value, filters)
  if (view.storedUpdates === 0 && view.latestRun.status === 'never') {
    return <RadarScreen state={{ status: 'empty' }} canRunIngest={view.canRunIngest} />
  }
  const stale = staleReason(view)
  return (
    <RadarScreen
      filters={filters}
      state={stale ? { status: 'stale', data: view, reason: stale } : { status: 'success', data: view }}
    />
  )
}

/** The daily ingest has not finished in a day and a half, and none is running now. */
function staleReason(view: RadarView): string | undefined {
  if (view.latestRun.status === 'run' && view.latestRun.run.state === 'running') return undefined
  if (view.lastFinishedAt && Date.now() - view.lastFinishedAt.getTime() < RADAR_STALE_AFTER_MS)
    return undefined
  return view.lastFinishedAt
    ? 'the last successful ingest finished more than a day ago'
    : 'no ingest has finished successfully yet'
}
