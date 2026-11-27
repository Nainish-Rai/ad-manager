import Link from 'next/link'

import type { AdWorkspace } from '@/server/services/ads-queries'
import { adTitle, CHANNEL_LABELS } from '@/server/services/ads-fields'
import { Button } from '@/ui/button'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { AdEditor } from './ad-editor'

export function AdEditorScreen({
  state,
  reviewFindingsHref,
}: {
  state: AsyncState<AdWorkspace>
  reviewFindingsHref?: string
}) {
  const title = state.status === 'success' ? adTitle(state.data.version.fields) : 'Ad'
  const description =
    state.status === 'success'
      ? `${state.data.ad.brandName} · ${CHANNEL_LABELS[state.data.ad.channel]}`
      : 'Edit the copy, see Quick Check Findings and submit for the full Check.'
  return (
    <Screen title={title} description={description}>
      {reviewFindingsHref ? (
        <div className="flex justify-end">
          <Button variant="outline" nativeButton={false} render={<Link href={reviewFindingsHref} />}>
            Review Findings
          </Button>
        </div>
      ) : null}
      <AsyncView state={state} empty={{ title: 'Ad not found', detail: 'It may have been removed.' }}>
        {(workspace) => <AdEditor key={workspace.version.id} workspace={workspace} />}
      </AsyncView>
    </Screen>
  )
}
