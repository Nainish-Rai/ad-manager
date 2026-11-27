import { RadarScreen } from '@/features/radar/radar-screen'

export default function Loading() {
  return <RadarScreen state={{ status: 'loading' }} />
}
