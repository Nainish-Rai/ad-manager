import Link from 'next/link'

import type { BrandSummary } from '@/server/services/brands'
import { Button } from '@/ui/button'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { NewAdForm } from './new-ad-form'

export function NewAdScreen({ state }: { state: AsyncState<{ brands: readonly BrandSummary[] }> }) {
  return (
    <Screen title="New Ad" description="Pick the channel and Brand. You write the copy in the editor next.">
      <AsyncView
        state={state}
        empty={{
          title: 'No Brands yet',
          detail:
            'Every Ad belongs to a Brand, whose Product Profile the Check reads. An Admin adds Brands in Settings.',
          action: (
            <Button nativeButton={false} render={<Link href="/settings" />}>
              Go to Settings
            </Button>
          ),
        }}
      >
        {(data) => <NewAdForm brands={data.brands} />}
      </AsyncView>
    </Screen>
  )
}
