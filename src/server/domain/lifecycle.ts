import { err, ok, type Result } from './result'
import type { Role } from './roles'
import type { AdState } from './states'
import type { CheckVerdict } from './verdict'

/**
 * The Ad lifecycle (#1, Lifecycle). One table drives both the services (`transition`) and the UI
 * (`allowedActions`), so a screen can never offer an action the service would deny.
 */

export type AdEvent =
  | { type: 'edit' }
  | { type: 'start_check' }
  | { type: 'check_completed'; verdict: CheckVerdict }
  | { type: 'check_failed' }
  | { type: 'recheck' }
  | { type: 'submit'; unjustifiedFindingCount: number }
  | { type: 'approve' }
  | { type: 'request_changes' }
  | { type: 'reject' }
  | { type: 'flag_re_review' }

export type AdEventType = AdEvent['type']

export type LifecycleReason =
  | 'invalid_transition'
  | 'forbidden_role'
  | 'author_cannot_review'
  | 'check_in_progress'
  | 'not_checked'
  | 'check_incomplete'
  | 'awaiting_recheck'
  | 'blocked_cannot_submit'
  | 'missing_justification'
  | 'already_submitted'
  | 'already_approved'
  | 'not_in_review'

/** Who causes an event: a member of the Organization, or a workflow acting for the system. */
export type LifecycleActor = { kind: 'member'; userId: string; role: Role } | { kind: 'system' }

/** What the lifecycle needs to know about an Ad Version. */
export type LifecycleAd = { state: AdState; authorId: string }

/** Who may cause a move. */
type Permission = 'author_roles' | 'independent_reviewer' | 'system'

type Move<E extends AdEvent> = {
  kind: 'move'
  by: Permission
  to: (event: E) => Result<AdState, LifecycleReason>
}
type Deny = { kind: 'deny'; reason: LifecycleReason }
type Outcome<E extends AdEvent> = Move<E> | Deny

type Row = { [T in AdEventType]: Outcome<Extract<AdEvent, { type: T }>> }

const AUTHOR_ROLES: readonly Role[] = ['marketer', 'admin']

function move(by: Permission, to: AdState): Move<AdEvent> {
  return { kind: 'move', by, to: () => ok(to) }
}

function moveWhen<E extends AdEvent>(
  by: Permission,
  to: (event: E) => Result<AdState, LifecycleReason>,
): Move<E> {
  return { kind: 'move', by, to }
}

function deny(reason: LifecycleReason): Deny {
  return { kind: 'deny', reason }
}

function stateForCheck(
  event: Extract<AdEvent, { type: 'check_completed' }>,
): Result<AdState, LifecycleReason> {
  switch (event.verdict) {
    case 'blocked':
      return ok('blocked')
    case 'incomplete':
      return ok('check_incomplete')
    case 'non_compliant':
      return ok('non_compliant')
    case 'compliant_review_pending':
      return ok('compliant_review_pending')
  }
}

function submitWithJustifications(
  event: Extract<AdEvent, { type: 'submit' }>,
): Result<AdState, LifecycleReason> {
  return event.unjustifiedFindingCount > 0 ? err('missing_justification') : ok('in_review')
}

const invalid = deny('invalid_transition')
const reviewMoves = {
  approve: move('independent_reviewer', 'approved'),
  request_changes: move('independent_reviewer', 'changes_requested'),
  reject: move('independent_reviewer', 'rejected'),
}
const notInReview = {
  approve: deny('not_in_review'),
  request_changes: deny('not_in_review'),
  reject: deny('not_in_review'),
}
const systemOnly = {
  check_completed: invalid,
  check_failed: invalid,
  flag_re_review: invalid,
}

/** Every (state, event) pair. A missing pair is a type error. */
const TABLE: Record<AdState, Row> = {
  draft: {
    edit: move('author_roles', 'draft'),
    start_check: move('author_roles', 'checking'),
    recheck: invalid,
    submit: deny('not_checked'),
    ...notInReview,
    ...systemOnly,
  },
  checking: {
    edit: deny('check_in_progress'),
    start_check: deny('check_in_progress'),
    recheck: deny('check_in_progress'),
    submit: deny('check_in_progress'),
    ...notInReview,
    ...systemOnly,
    check_completed: moveWhen('system', stateForCheck),
    check_failed: move('system', 'draft'),
  },
  check_incomplete: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: deny('check_incomplete'),
    ...notInReview,
    ...systemOnly,
  },
  blocked: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: deny('blocked_cannot_submit'),
    ...notInReview,
    ...systemOnly,
  },
  non_compliant: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: moveWhen('author_roles', submitWithJustifications),
    ...notInReview,
    ...systemOnly,
  },
  compliant_review_pending: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: move('author_roles', 'in_review'),
    ...notInReview,
    ...systemOnly,
  },
  in_review: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: deny('already_submitted'),
    ...reviewMoves,
    ...systemOnly,
  },
  approved: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: invalid,
    submit: deny('already_approved'),
    approve: deny('already_approved'),
    request_changes: deny('already_approved'),
    reject: deny('already_approved'),
    ...systemOnly,
    flag_re_review: move('system', 'needs_re_review'),
  },
  changes_requested: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: invalid,
    submit: invalid,
    ...notInReview,
    ...systemOnly,
  },
  rejected: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: invalid,
    submit: invalid,
    ...notInReview,
    ...systemOnly,
  },
  // New Findings after a Rule Pack bump: the re-check result routes through the normal Verdict before any
  // Review, so an open S1 can never be re-approved.
  needs_re_review: {
    edit: move('author_roles', 'draft'),
    start_check: invalid,
    recheck: move('system', 'checking'),
    submit: deny('awaiting_recheck'),
    approve: deny('awaiting_recheck'),
    request_changes: deny('awaiting_recheck'),
    reject: deny('awaiting_recheck'),
    ...systemOnly,
  },
}

function permits(by: Permission, ad: LifecycleAd, actor: LifecycleActor): Result<true, LifecycleReason> {
  switch (by) {
    case 'system':
      return actor.kind === 'system' ? ok(true) : err('invalid_transition')
    case 'author_roles':
      return actor.kind === 'member' && AUTHOR_ROLES.includes(actor.role) ? ok(true) : err('forbidden_role')
    case 'independent_reviewer':
      if (actor.kind !== 'member' || actor.role !== 'reviewer') return err('forbidden_role')
      return actor.userId === ad.authorId ? err('author_cannot_review') : ok(true)
  }
}

function outcomeFor<E extends AdEvent>(state: AdState, event: E): Outcome<E> {
  return TABLE[state][event.type] as Outcome<E>
}

/** The next state for an event, or the Reason it is denied. */
export function transition(
  ad: LifecycleAd,
  event: AdEvent,
  actor: LifecycleActor,
): Result<AdState, LifecycleReason> {
  const outcome = outcomeFor(ad.state, event)
  if (outcome.kind === 'deny') return err(outcome.reason)
  const permitted = permits(outcome.by, ad, actor)
  if (!permitted.ok) return permitted
  return outcome.to(event)
}

/** Actions a member can start from the UI. System events never appear as buttons. */
export const AD_ACTIONS = ['edit', 'start_check', 'submit', 'approve', 'request_changes', 'reject'] as const
export type AdAction = (typeof AD_ACTIONS)[number]

/**
 * The actions to offer `actor` on `ad`. Event-data guards (such as missing Justifications) are not
 * evaluated here; the submit form collects that data and the service applies the guard.
 */
export function allowedActions(ad: LifecycleAd, actor: LifecycleActor): AdAction[] {
  return AD_ACTIONS.filter((action) => {
    const outcome = TABLE[ad.state][action]
    return outcome.kind === 'move' && permits(outcome.by, ad, actor).ok
  })
}
