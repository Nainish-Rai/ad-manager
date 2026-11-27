import { SettingsScreen } from '@/features/settings/settings-screen'

export default function Loading() {
  return <SettingsScreen canEdit={false} state={{ status: 'loading' }} dataExport={{ status: 'loading' }} />
}
