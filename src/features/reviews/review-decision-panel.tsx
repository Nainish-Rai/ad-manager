'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'

import { MAX_REVIEW_COMMENT_LENGTH, SIGNATURE_MEANING } from '@/server/services/reviews-signature'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { approveAction, rejectAction, requestChangesAction, type ReviewActionResult } from './actions'

type ReviewAction = 'approve' | 'request_changes' | 'reject'
type Failure = Extract<ReviewActionResult, { ok: false }>
type Outcome = { status: 'idle' } | { status: 'failed'; failure: Failure }

const TEXTAREA =
  'border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3'

/**
 * Approve (re-enter the password and sign), request changes or reject, each with a comment. The buttons come
 * from the lifecycle's allowed actions, so the panel never offers what the service would deny.
 */
export function ReviewDecisionPanel({
  adVersionId,
  actions,
}: {
  adVersionId: string
  actions: readonly ReviewAction[]
}) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [praise, setPraise] = useState('')
  const [comment, setComment] = useState('')
  const [outcome, setOutcome] = useState<Outcome>({ status: 'idle' })
  const [busy, setBusy] = useState<ReviewAction | 'none'>('none')
  const [pending, startTransition] = useTransition()
  // One key per attempt: a double click or a retried request records one Review, not two.
  const attemptKey = useRef<string>(crypto.randomUUID())

  function perform(kind: ReviewAction, action: () => Promise<ReviewActionResult>) {
    setBusy(kind)
    startTransition(async () => {
      const result = await action()
      attemptKey.current = crypto.randomUUID()
      setBusy('none')
      if (result.ok) {
        setOutcome({ status: 'idle' })
        router.refresh()
        return
      }
      setOutcome({ status: 'failed', failure: result })
      if (result.reason === 'reauth_failed') setPassword('')
      // The screen re-reads so a superseded or already-decided Ad Version shows its current state.
      if (result.reason === 'stale_version' || result.reason === 'not_in_review') router.refresh()
    })
  }

  const approve = () =>
    perform('approve', () =>
      approveAction({
        adVersionId,
        password,
        praise: praise.trim() || undefined,
        idempotencyKey: attemptKey.current,
      }),
    )
  const decideWithComment = (kind: 'request_changes' | 'reject') => {
    if (!comment.trim()) {
      setOutcome({
        status: 'failed',
        failure: { ok: false, reason: 'missing_comment', message: messages.reviews.missing_comment },
      })
      return
    }
    const action = kind === 'reject' ? rejectAction : requestChangesAction
    perform(kind, () => action({ adVersionId, comment, idempotencyKey: attemptKey.current }))
  }

  const failure = outcome.status === 'failed' ? outcome.failure : undefined
  return (
    <div className="flex flex-col gap-4">
      {failure && failure.reason !== 'reauth_failed' && failure.reason !== 'missing_comment' ? (
        <FailureNotice failure={failure} />
      ) : null}
      {actions.includes('approve') ? (
        <Card className="flex flex-col gap-3 p-4">
          <h2 className="text-foreground font-medium">Approve</h2>
          <p className="text-muted-foreground text-xs">
            Your signature records “{SIGNATURE_MEANING}” for this Ad Version with your name and the time.
            Re-enter your password to sign.
          </p>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              approve()
            }}
          >
            <Field
              id="signature-password"
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              aria-invalid={failure?.reason === 'reauth_failed' || undefined}
              aria-describedby={failure?.reason === 'reauth_failed' ? 'signature-password-error' : undefined}
              onChange={(event) => setPassword(event.target.value)}
            />
            {failure?.reason === 'reauth_failed' ? (
              <p id="signature-password-error" role="alert" className="text-destructive text-xs">
                {failure.message.title} {failure.message.action}
              </p>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="review-praise" className="text-foreground text-sm">
                Praise for the Marketer (optional)
              </label>
              <textarea
                id="review-praise"
                rows={2}
                maxLength={MAX_REVIEW_COMMENT_LENGTH}
                value={praise}
                onChange={(event) => setPraise(event.target.value)}
                placeholder="Shown with “Approved by” on the Ad"
                className={TEXTAREA}
              />
            </div>
            <Button type="submit" disabled={!password || pending} loading={busy === 'approve'}>
              Sign and approve
            </Button>
          </form>
        </Card>
      ) : null}
      {actions.includes('request_changes') || actions.includes('reject') ? (
        <Card className="flex flex-col gap-3 p-4">
          <h2 className="text-foreground font-medium">Request changes or reject</h2>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="review-comment" className="text-foreground text-sm">
              Comment for the Marketer
            </label>
            <textarea
              id="review-comment"
              rows={3}
              maxLength={MAX_REVIEW_COMMENT_LENGTH}
              value={comment}
              aria-invalid={failure?.reason === 'missing_comment' || undefined}
              onChange={(event) => setComment(event.target.value)}
              placeholder="What needs to change, or why it can't run"
              className={TEXTAREA}
            />
            {failure?.reason === 'missing_comment' ? (
              <p role="alert" className="text-destructive text-xs">
                {failure.message.title} {failure.message.action}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {actions.includes('request_changes') ? (
              <Button
                variant="outline"
                disabled={pending}
                loading={busy === 'request_changes'}
                onClick={() => decideWithComment('request_changes')}
              >
                Request changes
              </Button>
            ) : null}
            {actions.includes('reject') ? (
              <Button
                variant="destructive"
                disabled={pending}
                loading={busy === 'reject'}
                onClick={() => decideWithComment('reject')}
              >
                Reject
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}
    </div>
  )
}

function FailureNotice({ failure }: { failure: Failure }) {
  const signedOut = failure.reason === 'session_expired' || failure.reason === 'unauthenticated'
  return (
    <div className="flex flex-col gap-2" role="alert">
      <Notice tone={failure.reason === 'stale_version' || signedOut ? 'warning' : 'destructive'}>
        <span className="font-medium">{failure.message.title}</span> {failure.message.action}
      </Notice>
      {signedOut ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          nativeButton={false}
          render={<Link href="/sign-in?reason=session_expired" />}
        >
          Sign in again
        </Button>
      ) : null}
    </div>
  )
}
