import type { ExportPanel as ExportPanelData } from '@/server/services/exports'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { ExportPanel } from './export-panel'

/** On the Ad, below the editor: export for an Approved Ad Version, or why it is refused. */
export function ExportSection({
  state,
}: {
  state: AsyncState<Extract<ExportPanelData, { status: 'ready' }>>
}) {
  return (
    <section
      aria-labelledby="export-heading"
      className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-8 pb-8"
    >
      <h2 id="export-heading" className="text-foreground font-medium">
        Export
      </h2>
      <AsyncView
        state={state}
        empty={{ title: 'Nothing to export', detail: 'This Ad Version has no copy fields filled in.' }}
      >
        {(panel) => <ExportPanel panel={panel} />}
      </AsyncView>
    </section>
  )
}
