'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'

import { MAX_DISMISSAL_REASON_LENGTH } from '@/server/services/findings-limits'
import type { Severity } from '@/server/domain/verdict'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { messages } from '../../shared/messages'
import { dismissFindingAction, type DismissActionResult } from './actions'

type Failure = Extract<DismissActionResult, { ok: false }>

const TEXTAREA =
  'border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3'

/** Reasons after which the screen re-reads, because the Finding or the Ad Version moved on. */
const REFRESH_ON: readonly Failure['reason'][] = ['already_dismissed', 'stale_version', 'not_in_review']

/**
 * "Dismiss as wrong" beside a Finding's badges. Opens a small form for the required reason; on success the
 * screen re-reads, so the recomputed Verdict per Layer and the Ad's state show at once.
 */
export function DismissFinding({
  findingId,
  adVersionId,
  severity,
}: {
  findingId: string
  adVersionId: string
  severity: Severity
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [failure, setFailure] = useState<Failure | undefined>()
  const [pending, startTransition] = useTransition()
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const id = useId()

  useEffect(() => {
    if (open) reasonRef.current?.focus()
  }, [open])

  function close() {
    setOpen(false)
    setFailure(undefined)
  }

  function submit() {
    if (!reason.trim()) {
      setFailure({
        ok: false,
        reason: 'missing_dismissal_reason',
        message: messages.findings.missing_dismissal_reason,
      })
      reasonRef.current?.focus()
      return
    }
    startTransition(async () => {
      const result = await dismissFindingAction({ findingId, expectedAdVersionId: adVersionId, reason })
      if (result.ok) {
        close()
        setReason('')
        router.refresh()
        return
      }
      setFailure(result)
      if (REFRESH_ON.includes(result.reason)) router.refresh()
    })
  }

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        Dismiss as wrong
      </Button>
      {open ? (
        <Card
          id={`${id}-panel`}
          className="absolute top-full right-0 z-10 mt-2 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4 shadow-lg"
          onKeyDown={(event) => {
            if (event.key === 'Escape') close()
          }}
        >
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <p className="text-muted-foreground text-xs">
              {severity === 'S1' ? 'An S1 can only be dismissed as wrong, never accepted as a risk. ' : ''}
              The Verdict is recomputed without this Finding, and your reason goes to the eval set.
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-reason`} className="text-foreground text-sm">
                Why is this Finding wrong?
              </label>
              <textarea
                id={`${id}-reason`}
                ref={reasonRef}
                rows={3}
                maxLength={MAX_DISMISSAL_REASON_LENGTH}
                value={reason}
                aria-invalid={failure?.reason === 'missing_dismissal_reason' || undefined}
                aria-describedby={failure ? `${id}-error` : undefined}
                onChange={(event) => setReason(event.target.value)}
                placeholder="For example: the claim is in the Approved Claims library"
                className={TEXTAREA}
              />
            </div>
            {failure ? (
              <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
                {failure.message.title} {failure.message.action}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" size="sm" loading={pending} disabled={pending}>
                Dismiss
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  )
}
