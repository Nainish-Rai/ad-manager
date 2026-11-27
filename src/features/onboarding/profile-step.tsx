'use client'

import { useActionState, useState, useTransition, type ReactNode } from 'react'

import type { SkippedProfileCheck } from '@/server/compliance'
import type { PrefilledFact, ProfilePrefill } from '@/server/services/onboarding'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'
import { Spinner } from '@/ui/spinner'

import { factLabels, listFacts, profileCheckLabels } from '../settings/copy'
import { SelectField, TextAreaField } from '../settings/profile-fields'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { confirmProfileAction, getProfilePrefillAction, type PrefillState } from './actions'
import { SkipButton } from './skip-button'
import { withKey } from './with-key'

type ProfileStepProps = {
  brandId: string
  version: number
  skippedChecks: readonly SkippedProfileCheck[]
  /** The Admin skipped this step earlier; it stays reachable. */
  skipped: boolean
}

/** Step 2: "N checks skipped" → AI pre-fill → the Admin confirms → the Check runs again. */
export function ProfileStep({ brandId, version, skippedChecks, skipped }: ProfileStepProps) {
  const [prefill, setPrefill] = useState<PrefillState>({ status: 'idle' })
  const [loading, startLoading] = useTransition()

  const loadPrefill = () => startLoading(async () => setPrefill(await getProfilePrefillAction()))

  if (loading) {
    return (
      <Card className="flex items-center gap-2 p-4 text-sm" aria-busy>
        <Spinner aria-hidden /> Reading your page to suggest your Product Profile…
      </Card>
    )
  }
  switch (prefill.status) {
    case 'idle':
      return <SkippedChecksPrompt skippedChecks={skippedChecks} skipped={skipped} onStart={loadPrefill} />
    case 'error':
      return (
        <div className="flex flex-col gap-3" role="alert">
          <Notice tone="destructive">
            <span className="font-medium">{prefill.message.title}</span> {prefill.message.action}
          </Notice>
          <div>
            <Button variant="outline" onClick={loadPrefill}>
              Try again
            </Button>
          </div>
        </div>
      )
    case 'ready':
      return (
        <ProfileForm brandId={brandId} version={version} prefill={prefill.view.prefill}>
          {prefill.view.status === 'unavailable' ? (
            <Notice tone="warning">
              <span className="font-medium">We could not pre-fill your Product Profile.</span>{' '}
              {messages.ai[prefill.view.reason].title} Fill in the facts by hand instead.
            </Notice>
          ) : (
            <Notice tone="info">
              We pre-filled these from your page. Facts marked <UncertainMark /> are guesses or missing: check
              them before you confirm.
            </Notice>
          )}
        </ProfileForm>
      )
  }
}

function SkippedChecksPrompt({
  skippedChecks,
  skipped,
  onStart,
}: {
  skippedChecks: readonly SkippedProfileCheck[]
  skipped: boolean
  onStart: () => void
}) {
  const count = skippedChecks.length
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-foreground text-base font-medium">
        {count} {count === 1 ? 'check' : 'checks'} skipped because we don&apos;t know your product yet
      </h2>
      {skipped ? (
        <p className="text-muted-foreground text-sm">You skipped this earlier. Finish it any time.</p>
      ) : null}
      <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-sm">
        {skippedChecks.map((check) => (
          <li key={check.checkerId}>
            {profileCheckLabels[check.checkerId]}{' '}
            <span className="text-xs">(needs {listFacts(check.missing)})</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button onClick={onStart}>Fill in my Product Profile</Button>
        {skipped ? null : <SkipButton step="profile" />}
      </div>
    </Card>
  )
}

function ProfileForm({
  brandId,
  version,
  prefill,
  children,
}: {
  brandId: string
  version: number
  prefill: ProfilePrefill
  children: ReactNode
}) {
  const [state, action, pending] = useActionState(withKey(confirmProfileAction), { status: 'idle' })
  const { facts } = prefill
  if (pending) {
    return (
      <Card className="flex items-center gap-2 p-4 text-sm" aria-busy>
        <Spinner aria-hidden /> Saving your Product Profile and running the Check again…
      </Card>
    )
  }
  return (
    <Card className="flex flex-col gap-4 p-4">
      <h2 className="text-foreground text-base font-medium">Confirm your Product Profile</h2>
      {children}
      {state.status === 'error' ? (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      ) : null}
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="brandId" value={brandId} />
        <input type="hidden" name="expectedVersion" value={version} />
        <div className="grid gap-4 sm:grid-cols-2">
          <YesNo name="prescription" fact={facts.prescription} />
          <YesNo name="compounded" fact={facts.compounded} />
          <Text name="activeIngredient" fact={facts.activeIngredient} />
          <Text
            name="relatedBrandNameDrug"
            fact={facts.relatedBrandNameDrug}
            hint="Only for compounded products."
          />
          <Text
            name="compoundingPharmacy"
            fact={facts.compoundingPharmacy}
            hint="Only for compounded products."
          />
          <SelectField
            id="certificationStatus"
            name="certificationStatus"
            label={labelFor('certificationStatus', facts.certificationStatus)}
            defaultValue={facts.certificationStatus.value ?? ''}
            hint="Only for prescription products."
          >
            <option value="">Unknown</option>
            <option value="none">None</option>
            <option value="pending">Pending</option>
            <option value="certified">Certified</option>
          </SelectField>
        </div>
        <TextAreaField
          id="requiredDisclosures"
          name="requiredDisclosures"
          label={labelFor('requiredDisclosures', facts.requiredDisclosures)}
          hint="One per line."
          defaultValue={facts.requiredDisclosures.value?.join('\n') ?? ''}
        />
        <TextAreaField
          id="safetyInformation"
          name="safetyInformation"
          label={labelFor('safetyInformation', facts.safetyInformation)}
          rows={4}
          defaultValue={facts.safetyInformation.value ?? ''}
        />
        <div>
          <Button type="submit">Confirm and check again</Button>
        </div>
      </form>
    </Card>
  )
}

function YesNo({ name, fact }: { name: 'prescription' | 'compounded'; fact: PrefilledFact<boolean> }) {
  const value = fact.value === undefined ? '' : fact.value ? 'yes' : 'no'
  return (
    <SelectField id={name} name={name} label={labelFor(name, fact)} defaultValue={value}>
      <option value="">Unknown</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
    </SelectField>
  )
}

function Text({
  name,
  fact,
  hint,
}: {
  name: 'activeIngredient' | 'relatedBrandNameDrug' | 'compoundingPharmacy'
  fact: PrefilledFact<string>
  hint?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Field id={name} name={name} label={labelFor(name, fact)} defaultValue={fact.value ?? ''} />
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  )
}

/** Uncertain facts carry a "check this" mark in their label so it reads with the field. */
function labelFor(name: keyof typeof factLabels, fact: PrefilledFact<unknown>): string {
  return fact.uncertain ? `${factLabels[name]} · check this` : factLabels[name]
}

function UncertainMark() {
  return <Badge variant="warning">check this</Badge>
}
