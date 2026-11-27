'use client'

import { useActionState, useEffect, useRef, useState, startTransition } from 'react'

import type { ScanFailureReason } from '@/server/services/onboarding'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'
import { Spinner } from '@/ui/spinner'

import { TextAreaField } from '../settings/profile-fields'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { runSampleCheckAction, scanHomepageAction, type ActionState } from './actions'
import { withKey } from './with-key'

const PROGRESS_STEP_MS = 2500
const SCAN_PROGRESS = [
  'Fetching your homepage…',
  'Reading the page text and looking for tracking pixels…',
  'Checking the wording against FDA, FTC, Meta and Google Rules…',
  'Asking the AI judge about wording the lists miss…',
  'Working out the Verdict for each Layer…',
] as const
const AD_PROGRESS = [
  'Reading the ad…',
  'Checking the wording against FDA, FTC, Meta and Google Rules…',
  'Asking the AI judge about wording the lists miss…',
  'Working out the Verdict for each Layer…',
] as const

type ScanStepProps = {
  website: { status: 'unknown' } | { status: 'known'; url: string }
  /** The last scan that could not read the homepage, so the fallback shows first. */
  failure?: { url: string; reason: ScanFailureReason }
}

/** Step 1: scan the homepage, with the paste-an-ad and sample-ad fallbacks always one click away. */
export function ScanStep({ website, failure }: ScanStepProps) {
  const [scanState, scanAction, scanning] = useActionState(withKey(scanHomepageAction), { status: 'idle' })
  const [adState, adAction, checkingAd] = useActionState(withKey(runSampleCheckAction), { status: 'idle' })
  const formRef = useRef<HTMLFormElement>(null)
  const started = useRef(false)
  const autoStart = website.status === 'known' && !failure

  // A known website from sign-up is scanned without any other input (#14 acceptance).
  useEffect(() => {
    if (!autoStart || started.current || !formRef.current) return
    started.current = true
    const formData = new FormData(formRef.current)
    startTransition(() => scanAction(formData))
  }, [autoStart, scanAction])

  if (scanning) return <Progress lines={SCAN_PROGRESS} />
  if (checkingAd) return <Progress lines={AD_PROGRESS} />

  return (
    <div className="flex flex-col gap-4">
      {failure ? <ScanFailure failure={failure} /> : null}
      {/* A failed scan is recorded, so the page already shows it as `failure`; show other errors here. */}
      {failure ? null : <ActionError state={scanState} />}
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-foreground text-base font-medium">Check your homepage</h2>
        <form ref={formRef} action={scanAction} className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <Field
              id="url"
              name="url"
              label="Company website"
              inputMode="url"
              placeholder="yourcompany.com"
              defaultValue={failure?.url ?? (website.status === 'known' ? website.url : '')}
              required
            />
          </div>
          <Button type="submit">{failure ? 'Scan again' : 'Scan homepage'}</Button>
        </form>
      </Card>
      <Fallback adAction={adAction} adState={adState} prominent={Boolean(failure)} />
    </div>
  )
}

function ScanFailure({ failure }: { failure: NonNullable<ScanStepProps['failure']> }) {
  const message = messages.onboarding[failure.reason]
  return (
    <Notice tone="warning">
      <span className="font-medium">{message.title}</span> {message.action}{' '}
      <span className="text-muted-foreground">({failure.url})</span>
    </Notice>
  )
}

function Fallback({
  adAction,
  adState,
  prominent,
}: {
  adAction: (formData: FormData) => void
  adState: ActionState
  prominent: boolean
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-foreground text-base font-medium">
        {prominent ? 'Check an ad instead' : 'No website handy? Check an ad instead'}
      </h2>
      <ActionError state={adState} />
      <form action={adAction} className="flex flex-col gap-3">
        <TextAreaField id="text" name="text" label="Paste your ad text" rows={4} required />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant={prominent ? 'default' : 'outline'}>
            Check this ad
          </Button>
        </div>
      </form>
      <form action={adAction}>
        <input type="hidden" name="useSampleAd" value="true" />
        <Button type="submit" variant="ghost">
          Try a sample GLP-1 ad
        </Button>
      </form>
    </Card>
  )
}

function ActionError({ state }: { state: ActionState }) {
  if (state.status !== 'error') return null
  return (
    <Notice tone="destructive">
      <span className="font-medium">{state.message.title}</span> {state.message.action}
    </Notice>
  )
}

/** Progress copy while a Check runs; it advances on a timer since the Check runs in one request. */
function Progress({ lines }: { lines: readonly string[] }) {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setIndex((at) => Math.min(at + 1, lines.length - 1)), PROGRESS_STEP_MS)
    return () => clearInterval(timer)
  }, [lines.length])
  return (
    <Card className="flex flex-col gap-3 p-6" aria-busy aria-live="polite">
      <p className="text-foreground flex items-center gap-2 font-medium">
        <Spinner aria-hidden /> Running your first Check
      </p>
      <ol className="flex flex-col gap-1 text-sm">
        {lines.map((line, at) => (
          <li key={line} className={at <= index ? 'text-foreground' : 'text-muted-foreground/60'}>
            {at < index ? '✓ ' : at === index ? '… ' : ''}
            {line}
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground text-xs">This usually takes under a minute.</p>
    </Card>
  )
}
