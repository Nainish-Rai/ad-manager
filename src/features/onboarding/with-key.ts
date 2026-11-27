import type { ActionState } from './actions'

type FormAction = (previous: ActionState, formData: FormData) => Promise<ActionState>

/** Each submit is one attempt with its own idempotency key; forms unmount while their action runs. */
export function withKey(action: FormAction): FormAction {
  return (previous, formData) => {
    formData.set('idempotencyKey', crypto.randomUUID())
    return action(previous, formData)
  }
}
