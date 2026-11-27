import { Badge } from '@/ui/badge'

import { AsyncView, type AsyncState } from './async-view'
import { messages } from './messages'
import { Screen } from './screen'

type Sample = { label: string }

const SAMPLES: { name: string; state: AsyncState<Sample> }[] = [
  { name: 'idle', state: { status: 'idle' } },
  { name: 'loading', state: { status: 'loading' } },
  { name: 'streaming', state: { status: 'streaming', data: { label: 'Variant 2 of 5 drafted' } } },
  { name: 'empty', state: { status: 'empty' } },
  { name: 'success', state: { status: 'success', data: { label: 'Checked: no Findings, full coverage' } } },
  {
    name: 'partial',
    state: { status: 'partial', data: { label: 'Checked with gaps' }, gaps: ['Product Profile incomplete'] },
  },
  {
    name: 'stale',
    state: {
      status: 'stale',
      data: { label: 'Checked yesterday' },
      reason: 'the FDA Rule Pack was bumped since',
    },
  },
  { name: 'error', state: { status: 'error', message: messages.ai.ai_timeout } },
  { name: 'denied', state: { status: 'denied', message: messages.common.forbidden_role } },
]

/** Every shared async rendering on one page, for manual and browser testing. Not in the navigation. */
export function StatesGallery() {
  return (
    <Screen title="States" description="Every rendering of the shared async view.">
      {SAMPLES.map((sample) => (
        <section key={sample.name} className="flex flex-col gap-2">
          <Badge>{sample.name}</Badge>
          <AsyncView
            state={sample.state}
            empty={{
              title: 'Nothing here yet',
              detail: 'The empty state explains what will appear and how to start.',
            }}
            idle={<p className="text-muted-foreground">Waiting for input.</p>}
          >
            {(data) => <p className="text-foreground">{data.label}</p>}
          </AsyncView>
        </section>
      ))}
    </Screen>
  )
}
