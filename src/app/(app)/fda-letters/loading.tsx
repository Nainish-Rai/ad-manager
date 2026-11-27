import { FdaLettersScreen } from '@/features/precedents/fda-letters-screen'

export default function Loading() {
  return <FdaLettersScreen state={{ status: 'loading' }} />
}
