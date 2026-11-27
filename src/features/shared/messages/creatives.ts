import type { CreativesReason, ImageReadingGap } from '@/server/services/creatives'

import { lifecycleMessages } from './lifecycle'
import { aiMessages } from './ai'
import { commonMessages } from './common'
import type { UserMessage } from './types'

export const creativesMessages: Record<CreativesReason, UserMessage> = {
  ...commonMessages,
  ...lifecycleMessages,
  ...aiMessages,
  upload_too_large: { title: 'That image is too large.', action: 'Upload an image under 10 MB.' },
  unsupported_file_type: { title: 'That file type is not supported.', action: 'Upload a PNG or JPEG.' },
  image_not_supported_for_channel: {
    title: 'Google search ads have no image.',
    action: 'Add images to Meta ads only.',
  },
}

/** Why an image's text or imagery could not be read. Shown with the image; the Check reports the same gap. */
export const imageReadingMessages: Record<ImageReadingGap, UserMessage> = {
  illegible: {
    title: 'The text in this image could not be read.',
    action: 'Use sharper, higher-contrast text, or check the image text by hand before submitting.',
  },
  image_missing: { title: 'The image file is missing.', action: 'Upload the image again.' },
  ai_not_configured: {
    title: 'Image reading is not set up.',
    action: 'Text and before/after imagery in this image are not checked until an Admin adds the AI key.',
  },
  ai_auth_failed: {
    title: 'Image reading could not sign in to the AI service.',
    action: 'Text and before/after imagery are not checked. Ask an Admin to check the AI key.',
  },
  ai_rate_limited: {
    title: 'Image reading is busy right now.',
    action: 'Text and before/after imagery are not checked yet. Try again in a minute.',
  },
  ai_timeout: {
    title: 'Image reading took too long.',
    action: 'Text and before/after imagery are not checked yet. Try again.',
  },
  ai_unavailable: {
    title: 'Image reading is unavailable.',
    action: 'Text and before/after imagery are not checked yet. Try again later.',
  },
  ai_invalid_output: {
    title: 'Image reading returned something we could not use.',
    action: 'Text and before/after imagery are not checked yet. Try again.',
  },
}
