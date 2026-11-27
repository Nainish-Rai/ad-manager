'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { ImageReading } from '@/server/services/creatives'
import { CREATIVE_MEDIA_TYPES, MAX_CREATIVE_BYTES } from '@/server/services/creatives-limits'

import { messages, type UserMessage } from '../shared/messages'
import { readCreativeAction, uploadCreativeAction } from './actions'

/** The image on the Ad Version the editor shows. */
export type AttachedImage = { status: 'none' } | { status: 'attached'; path: string }

/** Every state of the upload component (#9 States). */
export type CreativeUploadState =
  | { status: 'empty' }
  | { status: 'uploading'; previewUrl: string }
  | { status: 'rejected'; message: UserMessage; image: AttachedImage }
  | { status: 'reading'; path: string }
  | { status: 'read'; path: string; reading: ImageReading }
  | { status: 'reading_failed'; path: string; message: UserMessage }

export type UploadedCreative = { adVersionId: string; imagePath: string }

const UNEXPECTED: UserMessage = {
  title: 'Something went wrong on our side.',
  action: 'Try again; if it keeps happening, reload the page.',
}

/** Uploads replace the Ad Version, so the parent passes the new id back in through `adVersionId`. */
export function useCreativeUpload({
  adId,
  adVersionId,
  image,
  onUploaded,
}: {
  adId: string
  adVersionId: string
  image: AttachedImage
  onUploaded?: (uploaded: UploadedCreative) => void
}) {
  const [state, setState] = useState<CreativeUploadState>(() => initialState(image))

  const lastRead = useRef<string | undefined>(undefined)

  const read = useCallback(async (path: string) => {
    lastRead.current = path
    setState({ status: 'reading', path })
    try {
      const outcome = await readCreativeAction(path)
      setState(
        outcome.status === 'read'
          ? { status: 'read', path, reading: outcome.reading }
          : { status: 'reading_failed', path, message: outcome.message },
      )
    } catch {
      setState({ status: 'reading_failed', path, message: UNEXPECTED })
    }
  }, [])

  const attachedPath = image.status === 'attached' ? image.path : undefined
  useEffect(() => {
    // Reading is cached next to the image, so re-opening an Ad shows the result at once.
    if (attachedPath && attachedPath !== lastRead.current) void read(attachedPath)
  }, [attachedPath, read])

  const upload = useCallback(
    async (file: File) => {
      const refused = refusalFor(file)
      if (refused) {
        setState({ status: 'rejected', message: refused, image: currentImage(state, image) })
        return
      }
      const previewUrl = URL.createObjectURL(file)
      setState({ status: 'uploading', previewUrl })
      const formData = new FormData()
      formData.set('adId', adId)
      formData.set('expectedAdVersionId', adVersionId)
      formData.set('file', file)
      try {
        const outcome = await uploadCreativeAction(formData)
        if (outcome.status === 'error') {
          setState({ status: 'rejected', message: outcome.message, image })
          return
        }
        onUploaded?.({ adVersionId: outcome.adVersionId, imagePath: outcome.imagePath })
        await read(outcome.imagePath)
      } catch {
        setState({ status: 'rejected', message: UNEXPECTED, image })
      } finally {
        URL.revokeObjectURL(previewUrl)
      }
    },
    [adId, adVersionId, image, onUploaded, read, state],
  )

  const retryReading = useCallback(() => {
    if (state.status === 'reading_failed') void read(state.path)
  }, [read, state])

  return { state, upload, retryReading }
}

function initialState(image: AttachedImage): CreativeUploadState {
  return image.status === 'attached' ? { status: 'reading', path: image.path } : { status: 'empty' }
}

function refusalFor(file: File): UserMessage | undefined {
  if (!(CREATIVE_MEDIA_TYPES as readonly string[]).includes(file.type)) {
    return messages.creatives.unsupported_file_type
  }
  if (file.size > MAX_CREATIVE_BYTES) return messages.creatives.upload_too_large
  return undefined
}

/** The image still attached after a refused upload, so the refusal shows above it. */
function currentImage(state: CreativeUploadState, image: AttachedImage): AttachedImage {
  switch (state.status) {
    case 'read':
    case 'reading':
    case 'reading_failed':
      return { status: 'attached', path: state.path }
    case 'rejected':
      return state.image
    case 'empty':
    case 'uploading':
      return image
  }
}
