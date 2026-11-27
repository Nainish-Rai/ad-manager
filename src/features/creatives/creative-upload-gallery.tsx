'use client'

import { Badge } from '@/ui/badge'

import { messages } from '../shared/messages'
import { Screen } from '../shared/screen'
import { CreativeUploadView, type CreativeUploadState } from './creative-upload'

const PATH = 'creatives/sample/00000000-0000-4000-8000-000000000000.png'

const SAMPLE_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="#a9cce3"/><text x="80" y="86" font-family="sans-serif" font-size="14" text-anchor="middle">Sample image</text></svg>',
)}`

const read = (reading: Extract<CreativeUploadState, { status: 'read' }>['reading']): CreativeUploadState => ({
  status: 'read',
  path: PATH,
  reading,
})

const SAMPLES: { name: string; state: CreativeUploadState }[] = [
  { name: 'no image', state: { status: 'empty' } },
  { name: 'uploading', state: { status: 'uploading', previewUrl: SAMPLE_IMAGE } },
  {
    name: 'wrong type',
    state: {
      status: 'rejected',
      message: messages.creatives.unsupported_file_type,
      image: { status: 'none' },
    },
  },
  {
    name: 'too large (image kept)',
    state: {
      status: 'rejected',
      message: messages.creatives.upload_too_large,
      image: { status: 'attached', path: PATH },
    },
  },
  { name: 'reading', state: { status: 'reading', path: PATH } },
  {
    name: 'text read',
    state: read({
      status: 'read',
      text: 'Lose 30 lbs in 30 days\nStart your plan today',
      textLegibility: 'legible',
      beforeAfter: { detected: false, confidence: 0.95, description: 'A promotional graphic.' },
    }),
  },
  {
    name: 'before/after detected',
    state: read({
      status: 'read',
      text: 'BEFORE\nAFTER',
      textLegibility: 'legible',
      beforeAfter: {
        detected: true,
        confidence: 1,
        description: 'Two panels contrast a larger body labeled BEFORE with a slimmer one labeled AFTER.',
      },
    }),
  },
  {
    name: 'no text',
    state: read({
      status: 'read',
      text: '',
      textLegibility: 'no_text',
      beforeAfter: { detected: false, confidence: 0.9, description: 'A circle on a blue background.' },
    }),
  },
  {
    name: 'unreadable text (coverage gap)',
    state: read({
      status: 'read',
      text: '',
      textLegibility: 'illegible',
      beforeAfter: { detected: false, confidence: 0.7, description: 'Blurred text over a photo.' },
    }),
  },
  {
    name: 'vision model unavailable (coverage gap)',
    state: read({ status: 'unavailable', reason: 'ai_unavailable' }),
  },
  {
    name: 'reading request failed',
    state: { status: 'reading_failed', path: PATH, message: messages.creatives.session_expired },
  },
]

/** Every state of the image upload component, for manual and browser testing. Not in the navigation. */
export function CreativeUploadGallery() {
  return (
    <Screen title="Image upload states" description="Every rendering of the Ad image upload component (#9).">
      {SAMPLES.map((sample) => (
        <section key={sample.name} className="flex flex-col gap-2">
          <Badge>{sample.name}</Badge>
          <CreativeUploadView
            state={sample.state}
            onChoose={() => {}}
            onRetryReading={() => {}}
            imageSrc={() => SAMPLE_IMAGE}
          />
        </section>
      ))}
    </Screen>
  )
}
