'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'

import type { LifecycleReason } from '@/server/domain/lifecycle'
import {
  fieldsOverLimit,
  groupsMissingFields,
  normalizeFields,
  type AdFields,
} from '@/server/services/ads-fields'
import type { AdWorkspace } from '@/server/services/ads-queries'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { CreativeUpload } from '../creatives/creative-upload'

import { messages, type UserMessage } from '../shared/messages'
import { Notice } from '../shared/notice'
import { retryCheckAction, saveAdAction, submitAdAction, type ActionResult } from './actions'
import { AdStateBadge } from './ad-state-badge'
import { CopyFields } from './copy-fields'
import { FullCheckPanel } from './full-check-panel'
import { editConsequence } from './labels'
import { QuickCheckPanel, useQuickCheck } from './quick-check'
import { DestinationPanel } from './destination-panel'
import { appliedRewriteFor } from './rewrites/after-rewrite'
import { RewriteAppliedNotice } from './rewrites/rewrite-applied-notice'

type Failure = Extract<ActionResult, { ok: false }>
type Outcome = { status: 'idle' } | { status: 'failed'; failure: Failure }

/**
 * The Ad editor. Remounted for each Ad Version (keyed by its id), so after a save or reload the form holds
 * exactly what was stored.
 */
export function AdEditor({ workspace }: { workspace: AdWorkspace }) {
  const router = useRouter()
  const { ad, version } = workspace
  const editable = workspace.actions.includes('edit')
  const [fields, setFields] = useState<AdFields>(version.fields)
  const [destinationUrl, setDestinationUrl] = useState(version.destinationUrl ?? '')
  const [justifications, setJustifications] = useState<Record<string, string>>({})
  const [outcome, setOutcome] = useState<Outcome>({ status: 'idle' })
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<'save' | 'submit' | 'retry' | 'none'>('none')
  // One key per submit attempt: a double click or a retried request is recognised as the same submit.
  const submitKey = useRef<string>(crypto.randomUUID())
  const appliedRewrite = appliedRewriteFor(version.id)
  const quickCheck = useQuickCheck(ad.id, ad.channel, appliedRewrite?.quickCheck)

  const dirty =
    JSON.stringify(normalizeFields(ad.channel, fields)) !==
      JSON.stringify(normalizeFields(ad.channel, version.fields)) ||
    destinationUrl.trim() !== (version.destinationUrl ?? '')

  function changeField(key: string, value: string) {
    const next = { ...fields, [key]: value }
    setFields(next)
    quickCheck.schedule(next)
  }

  function perform(kind: 'save' | 'submit' | 'retry', action: () => Promise<ActionResult>) {
    setBusy(kind)
    startTransition(async () => {
      const result = await action()
      setOutcome(result.ok ? { status: 'idle' } : { status: 'failed', failure: result })
      if (kind === 'submit' && (result.ok || result.reason !== 'check_in_progress')) {
        submitKey.current = crypto.randomUUID()
      }
      setBusy('none')
      // A failure keeps this Ad Version on screen so its notice (and the reload offer) stays visible.
      if (result.ok) router.refresh()
    })
  }

  const save = () =>
    perform('save', () =>
      saveAdAction({
        adId: ad.id,
        expectedAdVersionId: version.id,
        fields,
        destinationUrl: destinationUrl.trim() || undefined,
      }),
    )
  const submit = () =>
    perform('submit', () =>
      submitAdAction({
        adId: ad.id,
        expectedAdVersionId: version.id,
        justifications: Object.entries(justifications)
          .filter(([, text]) => text.trim())
          .map(([findingId, text]) => ({ findingId, text })),
        idempotencyKey: submitKey.current,
      }),
    )
  const retry = () =>
    perform('retry', () =>
      retryCheckAction({ adId: ad.id, expectedAdVersionId: version.id, idempotencyKey: crypto.randomUUID() }),
    )

  const consequence = editConsequence(ad.state)
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-6">
        {outcome.status === 'failed' ? (
          <OutcomeNotice outcome={outcome.failure} onReload={() => router.refresh()} />
        ) : null}
        {appliedRewrite ? (
          <RewriteAppliedNotice rewrite={appliedRewrite} versionNumber={version.number} />
        ) : null}
        <Card className="flex flex-col gap-5 p-5">
          {!editable ? <ReadOnlyNote state={ad.state} /> : null}
          {ad.channel === 'meta' ? (
            <div className="flex flex-col gap-2">
              {editable && dirty ? (
                <p className="text-muted-foreground text-xs">
                  Save your copy changes before changing the image.
                </p>
              ) : null}
              <div inert={!editable || dirty} className={!editable || dirty ? 'opacity-60' : undefined}>
                <CreativeUpload
                  adId={ad.id}
                  adVersionId={version.id}
                  image={
                    version.imagePath ? { status: 'attached', path: version.imagePath } : { status: 'none' }
                  }
                  onUploaded={() => router.refresh()}
                />
              </div>
            </div>
          ) : null}
          <CopyFields channel={ad.channel} fields={fields} readOnly={!editable} onChange={changeField} />
          <Field
            id="destinationUrl"
            label="Destination URL (optional)"
            type="url"
            placeholder="https://"
            value={destinationUrl}
            readOnly={!editable}
            onChange={(event) => setDestinationUrl(event.target.value)}
          />
          <DestinationPanel workspace={workspace} destinationUrl={destinationUrl} />
          {editable ? (
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button onClick={save} disabled={!dirty || pending} loading={busy === 'save'}>
                Save
              </Button>
              <p className="text-muted-foreground text-xs">
                {dirty
                  ? (consequence ?? `Saving creates Ad Version ${version.number + 1}.`)
                  : `Ad Version ${version.number} saved.`}
              </p>
            </div>
          ) : null}
        </Card>
        <FullCheckPanel
          workspace={workspace}
          fields={fields}
          justifications={justifications}
          onJustify={(findingId, text) => setJustifications((current) => ({ ...current, [findingId]: text }))}
          onRetry={retry}
          retrying={busy === 'retry'}
        />
      </div>
      <aside className="flex flex-col gap-4">
        <SubmitCard
          workspace={workspace}
          fields={fields}
          dirty={dirty}
          pending={pending}
          submitting={busy === 'submit'}
          onSubmit={submit}
        />
        <QuickCheckPanel state={quickCheck.state} channel={ad.channel} fields={fields} />
      </aside>
    </div>
  )
}

function OutcomeNotice({ outcome, onReload }: { outcome: Failure; onReload: () => void }) {
  return (
    <div className="flex flex-col gap-2" role="alert">
      <Notice tone={outcome.reason === 'stale_version' ? 'warning' : 'destructive'}>
        <span className="font-medium">{outcome.message.title}</span> {outcome.message.action}
      </Notice>
      {outcome.reason === 'stale_version' ? (
        <Button variant="outline" size="sm" className="self-start" onClick={onReload}>
          Reload the latest Ad Version
        </Button>
      ) : null}
    </div>
  )
}

function ReadOnlyNote({ state }: { state: AdWorkspace['ad']['state'] }) {
  const copy =
    state === 'checking'
      ? 'The copy is locked while the full Check runs.'
      : 'You can read this Ad but your role cannot edit it.'
  return <Notice tone="info">{copy}</Notice>
}

type SubmitCardProps = {
  workspace: AdWorkspace
  fields: AdFields
  dirty: boolean
  pending: boolean
  submitting: boolean
  onSubmit: () => void
}

/** The Ad's state and what Submit does from here; denials show the lifecycle Reason's copy. */
function SubmitCard({ workspace, fields, dirty, pending, submitting, onSubmit }: SubmitCardProps) {
  const { ad, version } = workspace
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <AdStateBadge state={ad.state} />
        <span className="text-muted-foreground text-xs">Ad Version {version.number}</span>
      </div>
      <p className="text-muted-foreground text-xs">Saved by {version.authorName}</p>
      <SubmitAction
        workspace={workspace}
        blocker={submitBlocker(workspace, fields, dirty)}
        pending={pending}
        submitting={submitting}
        onSubmit={onSubmit}
      />
    </Card>
  )
}

/** Why Submit can't be pressed yet, checked in the browser before the service applies the same rules. */
function submitBlocker(workspace: AdWorkspace, fields: AdFields, dirty: boolean): UserMessage | undefined {
  if (dirty) return { title: 'You have unsaved changes.', action: 'Save them before submitting.' }
  if (workspace.submit.status !== 'starts_check') return undefined
  if (groupsMissingFields(workspace.ad.channel, fields).length > 0) return messages.ads.required_field_missing
  if (fieldsOverLimit(workspace.ad.channel, fields).length > 0) return messages.ads.character_limit_exceeded
  return undefined
}

function SubmitAction({
  workspace,
  blocker,
  pending,
  submitting,
  onSubmit,
}: {
  workspace: AdWorkspace
  blocker: UserMessage | undefined
  pending: boolean
  submitting: boolean
  onSubmit: () => void
}) {
  const { submit } = workspace
  switch (submit.status) {
    case 'starts_check':
      return (
        <SubmitButton
          label="Submit"
          blocker={blocker}
          pending={pending}
          submitting={submitting}
          onSubmit={onSubmit}
        >
          Runs the full Check on this Ad Version. A Compliant result goes straight to review.
        </SubmitButton>
      )
    case 'sends_to_review':
      return submit.findingsNeedingJustification.length > 0 ? (
        <SubmitButton
          label="Submit with Justifications"
          blocker={blocker}
          pending={pending}
          submitting={submitting}
          onSubmit={onSubmit}
        >
          Add a Justification to each S2 or S3 Finding ({submit.findingsNeedingJustification.length}), then
          submit.
        </SubmitButton>
      ) : (
        <SubmitButton
          label="Send to review"
          blocker={blocker}
          pending={pending}
          submitting={submitting}
          onSubmit={onSubmit}
        >
          Compliant — review pending. A Reviewer decides on this Ad Version.
        </SubmitButton>
      )
    case 'denied':
      return <DeniedSubmit reason={submit.reason} />
  }
}

function SubmitButton({
  label,
  blocker,
  pending,
  submitting,
  onSubmit,
  children,
}: {
  label: string
  blocker: UserMessage | undefined
  pending: boolean
  submitting: boolean
  onSubmit: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">{children}</p>
      {blocker ? (
        <p className="text-destructive text-xs">
          {blocker.title} {blocker.action}
        </p>
      ) : null}
      <Button onClick={onSubmit} disabled={Boolean(blocker) || pending} loading={submitting}>
        {label}
      </Button>
    </div>
  )
}

const DENIAL_TONES: Partial<Record<LifecycleReason, 'destructive' | 'warning'>> = {
  blocked_cannot_submit: 'destructive',
  check_incomplete: 'warning',
  awaiting_recheck: 'warning',
}

function DeniedSubmit({ reason }: { reason: LifecycleReason }) {
  const message = messages.lifecycle[reason]
  return (
    <Notice tone={DENIAL_TONES[reason] ?? 'info'}>
      <span className="font-medium">{message.title}</span> {message.action}
    </Notice>
  )
}
