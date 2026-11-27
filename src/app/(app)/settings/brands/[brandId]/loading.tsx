import { BrandScreen } from '@/features/settings/brand-screen'

export default function Loading() {
  return <BrandScreen title="Brand" state={{ status: 'loading' }} />
}
