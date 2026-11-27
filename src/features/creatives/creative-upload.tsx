'use client'

import { useId, useRef, type ReactNode } from 'react'

import type { ImageReading } from '@/server/services/creatives'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Spinner } from '@/ui/spinner'

import { imageReadingMessages } from '../shared/messages/creatives'
import type { UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'
import {
  useCreativeUpload,
  type AttachedImage,
  type CreativeUploadState,
  type UploadedCreative,
} from './use-creative-upload'

export type { AttachedImage, CreativeUploadState, UploadedCreative } from './use-creative-upload'

const ACCEPT = 'image/png,image/jpeg'

/**
 * The image creative on a Meta Ad: upload, preview and what the vision model read. The Ad editor (#5)
 * renders it with the current Ad Version and takes the new Ad Version id from `onUploaded`.
 */
export function CreativeUpload(props: {
  adId: string
  adVersionId: string
  image: AttachedImage
  onUploaded?: (uploaded: UploadedCreative) => void
}) {
  const { state, upload, retryReading } = useCreativeUpload(props)
  return <CreativeUploadView state={state} onChoose={upload} onRetryReading={retryReading} />
}

/** Renders one state. Exported so the states gallery can show every state without a server. */
export function CreativeUploadView({
  state,
  onChoose,
  onRetryReading,
  imageSrc = imageUrl,
}: {
  state: CreativeUploadState
  onChoose: (file: File) => void
  onRetryReading: () => void
  /** Where a stored image path is served from. */
  imageSrc?: (path: string) => string
}) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const choose = () => input.current?.click()
  return (
    <section aria-labelledby={`${inputId}-label`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${inputId}-label`} className="text-foreground text-sm font-medium">
          Image
        </h2>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onChoose(file)
          }}
        />
        {hasImage(state) ? (
          <Button variant="outline" size="sm" onClick={choose} disabled={state.status === 'uploading'}>
            Replace image
          </Button>
        ) : null}
      </div>
      <StateBody state={state} onChoose={choose} onRetryReading={onRetryReading} imageSrc={imageSrc} />
    </section>
  )
}

function StateBody({
  state,
  onChoose,
  onRetryReading,
  imageSrc,
}: {
  state: CreativeUploadState
  onChoose: () => void
  onRetryReading: () => void
  imageSrc: (path: string) => string
}) {
  switch (state.status) {
    case 'empty':
      return <EmptyImage onChoose={onChoose} />
    case 'uploading':
      return (
        <Preview src={state.previewUrl} dimmed>
          <Status>
            <Spinner aria-hidden /> Uploading…
          </Status>
        </Preview>
      )
    case 'rejected':
      return (
        <div className="flex flex-col gap-3">
          <MessageNotice tone="destructive" message={state.message} />
          {state.image.status === 'attached' ? (
            <Preview src={imageSrc(state.image.path)} />
          ) : (
            <EmptyImage onChoose={onChoose} />
          )}
        </div>
      )
    case 'reading':
      return (
        <Preview src={imageSrc(state.path)}>
          <Status>
            <Spinner aria-hidden /> Reading text and imagery…
          </Status>
        </Preview>
      )
    case 'read':
      return (
        <Preview src={imageSrc(state.path)}>
          <ReadingSummary reading={state.reading} />
        </Preview>
      )
    case 'reading_failed':
      return (
        <Preview src={imageSrc(state.path)}>
          <MessageNotice tone="destructive" message={state.message} />
          <Button variant="outline" size="sm" onClick={onRetryReading} className="self-start">
            Read again
          </Button>
        </Preview>
      )
  }
}

function EmptyImage({ onChoose }: { onChoose: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-2 border-dashed px-6 py-10 text-center">
      <p className="text-foreground font-medium">No image yet</p>
      <p className="text-muted-foreground max-w-sm text-sm">
        Add the image for this Meta ad. Its text and imagery are checked along with the copy. PNG or JPEG, up
        to 10 MB.
      </p>
      <Button variant="outline" onClick={onChoose} className="mt-2">
        Choose image
      </Button>
    </Card>
  )
}

function ReadingSummary({ reading }: { reading: ImageReading }) {
  if (reading.status === 'unavailable') {
    return <GapNotice message={imageReadingMessages[reading.reason]} />
  }
  return (
    <div className="flex flex-col gap-3">
      <ImageText reading={reading} />
      {reading.beforeAfter.detected ? (
        <Notice tone="warning">
          <span className="font-medium">Before/after imagery detected.</span> Meta does not allow it in health
          ads; the Check flags it on the Platform Layer.{' '}
          <span className="text-muted-foreground">{reading.beforeAfter.description}</span>
        </Notice>
      ) : (
        <p className="text-muted-foreground text-sm">No before/after imagery detected.</p>
      )}
    </div>
  )
}

function ImageText({ reading }: { reading: Extract<ImageReading, { status: 'read' }> }) {
  switch (reading.textLegibility) {
    case 'no_text':
      return <p className="text-muted-foreground text-sm">No text in this image.</p>
    case 'illegible':
      return <GapNotice message={imageReadingMessages.illegible} />
    case 'legible':
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-foreground text-sm font-medium">Text in image</p>
          <p className="bg-muted text-foreground rounded-lg px-3 py-2 text-sm whitespace-pre-line">
            {reading.text}
          </p>
        </div>
      )
  }
}

/** A coverage gap reads as a gap, never as "no issues". */
function GapNotice({ message }: { message: UserMessage }) {
  return (
    <div className="flex flex-col gap-2">
      <Badge variant="warning" className="self-start">
        Not checked
      </Badge>
      <MessageNotice tone="warning" message={message} />
    </div>
  )
}

function MessageNotice({ tone, message }: { tone: 'warning' | 'destructive'; message: UserMessage }) {
  return (
    <Notice tone={tone}>
      <span className="font-medium">{message.title}</span> {message.action}
    </Notice>
  )
}

function Preview({ src, dimmed, children }: { src: string; dimmed?: boolean; children?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row">
      {/* eslint-disable-next-line @next/next/no-img-element -- private uploads behind auth; no optimizer */}
      <img
        src={src}
        alt="Ad image"
        className={`bg-muted size-40 shrink-0 rounded-lg object-contain ${dimmed ? 'opacity-60' : ''}`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
    </Card>
  )
}

function Status({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
      {children}
    </p>
  )
}

function hasImage(state: CreativeUploadState): boolean {
  switch (state.status) {
    case 'empty':
      return false
    case 'rejected':
      return state.image.status === 'attached'
    case 'uploading':
    case 'reading':
    case 'read':
    case 'reading_failed':
      return true
  }
}

function imageUrl(path: string): string {
  return `/api/${path}`
}
