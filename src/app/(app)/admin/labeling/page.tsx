import { LabelingScreen } from '@/features/admin/labeling/labeling-screen'
import { messages } from '@/features/shared/messages'
import { requireOperator } from '@/server/auth'
import { getLabelingBoard, getLabelingBoardInput } from '@/server/services/evals'

/** Eval-set labeling: our concierge operators only, not an Organization's Admin. */
export default async function Page({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const operator = await requireOperator()
  if (!operator.ok)
    return <LabelingScreen state={{ status: 'denied', message: messages.evals[operator.reason] }} />
  const { filter } = getLabelingBoardInput.parse(await searchParams)
  const board = await getLabelingBoard(operator.value, { filter })
  return <LabelingScreen state={{ status: 'success', data: board }} filter={filter} />
}
