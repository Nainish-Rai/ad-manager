import type { AdState } from '@/server/domain/states'
import { Badge } from '@/ui/badge'

import { AD_STATE_LABELS } from './labels'

export function AdStateBadge({ state }: { state: AdState }) {
  const { label, tone } = AD_STATE_LABELS[state]
  return <Badge variant={tone}>{label}</Badge>
}
