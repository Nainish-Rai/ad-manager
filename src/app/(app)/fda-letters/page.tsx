import { messages } from '@/features/shared/messages'
import { FdaLettersScreen } from '@/features/precedents/fda-letters-screen'
import { requireOperator } from '@/server/auth'
import { getFdaLetters } from '@/server/services/precedents'

/** The FDA letter scraper and its stored letters: our concierge operators only. */
export default async function Page() {
  const operator = await requireOperator()
  if (!operator.ok)
    return <FdaLettersScreen state={{ status: 'denied', message: messages.precedents[operator.reason] }} />
  const letters = await getFdaLetters(operator.value)
  return (
    <FdaLettersScreen
      state={letters.length === 0 ? { status: 'empty' } : { status: 'success', data: letters }}
    />
  )
}
