'use client'

import { SettingsError } from '@/features/settings/settings-error'

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <SettingsError retry={reset} />
}
