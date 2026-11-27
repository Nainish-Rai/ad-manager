import { SettingsScreen } from '@/features/settings/settings-screen'
import type { AsyncState } from '@/features/shared/async-view'
import { messages } from '@/features/shared/messages'
import { requireActor } from '@/server/auth'
import { getBrands, type BrandSummary } from '@/server/services/brands'
import { getDataExportSummary, type DataExportSummary } from '@/server/services/data-export'

export default async function Page() {
  const actor = await requireActor()
  if (!actor.ok) {
    const denied = { status: 'denied', message: messages.brands[actor.reason] } as const
    return <SettingsScreen canEdit={false} state={denied} dataExport={denied} />
  }
  const [brands, dataExport] = await Promise.all([getBrands(actor.value), getDataExportSummary(actor.value)])
  return (
    <SettingsScreen
      canEdit={actor.value.role === 'admin'}
      state={stateFor(brands)}
      dataExport={dataExportStateFor(dataExport)}
    />
  )
}

function stateFor(brands: Awaited<ReturnType<typeof getBrands>>): AsyncState<BrandSummary[]> {
  if (!brands.ok) return { status: 'error', message: messages.brands[brands.reason] }
  return brands.value.length === 0 ? { status: 'empty' } : { status: 'success', data: brands.value }
}

/** Not an Admin is denied; empty datasets still render, since each one downloads as a file with headers. */
function dataExportStateFor(
  summary: Awaited<ReturnType<typeof getDataExportSummary>>,
): AsyncState<DataExportSummary> {
  if (summary.ok) return { status: 'success', data: summary.value }
  const message = messages.dataExport[summary.reason]
  return summary.reason === 'forbidden_role' ? { status: 'denied', message } : { status: 'error', message }
}
