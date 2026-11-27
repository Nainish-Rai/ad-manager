'use client'

import Link from 'next/link'
import { useActionState, type ReactNode } from 'react'

import type { OnboardingView } from '@/server/services/onboarding'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { Notice } from '../shared/notice'
import {
  chooseWatchesAction,
  finishOnboardingAction,
  inviteReviewerAction,
  type ActionState,
} from './actions'
import { SkipButton } from './skip-button'

type NextStepsProps = Pick<OnboardingView, 'claims' | 'reviewer' | 'radar'> & { finished: boolean }

/** Step 3: optional steps, each skippable and reachable again later. */
export function NextSteps({ claims, reviewer, radar, finished }: NextStepsProps) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby="next-steps">
      <h2 id="next-steps" className="text-foreground text-base font-medium">
        Optional next steps
      </h2>
      <ClaimsStep claims={claims} />
      <ReviewerStep reviewer={reviewer} />
      <RadarStep radar={radar} />
      <Finish finished={finished} />
    </section>
  )
}

function StepCard({
  title,
  status,
  children,
}: {
  title: string
  status: 'todo' | 'skipped' | 'done'
  children: ReactNode
}) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-foreground text-sm font-medium">{title}</h3>
        <StepBadge status={status} />
      </div>
      {children}
    </Card>
  )
}

function StepBadge({ status }: { status: 'todo' | 'skipped' | 'done' }) {
  switch (status) {
    case 'todo':
      return null
    case 'skipped':
      return <Badge>Skipped, finish any time</Badge>
    case 'done':
      return <Badge variant="success">Done</Badge>
  }
}

function ClaimsStep({ claims }: { claims: OnboardingView['claims'] }) {
  return (
    <StepCard title="Upload safety information or Approved Claims" status={claims.status}>
      {claims.status === 'done' ? (
        <p className="text-muted-foreground text-sm">
          Your claims library has content.{' '}
          <Link href="/claims" className="text-foreground underline underline-offset-4">
            Open Claims
          </Link>
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Checks compare claims with your Approved Claims library. Add prescribing information, studies or
            safety information to build it.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button render={<Link href="/claims" />} variant="outline">
              Go to Claims
            </Button>
            {claims.status === 'todo' ? <SkipButton step="claims" /> : null}
          </div>
        </>
      )}
    </StepCard>
  )
}

function ReviewerStep({ reviewer }: { reviewer: OnboardingView['reviewer'] }) {
  const [state, action, pending] = useActionState(inviteReviewerAction, { status: 'idle' })
  if (reviewer.status === 'done') {
    return (
      <StepCard title="Invite your Reviewer" status="done">
        <ReviewerInvited reviewer={reviewer} />
      </StepCard>
    )
  }
  return (
    <StepCard title="Invite your Reviewer" status={reviewer.status}>
      <p className="text-muted-foreground text-sm">
        Reviewers decide on Ads. They never review their own work.
      </p>
      <ActionError state={state} />
      <form action={action} className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field id="reviewerEmail" name="email" label="Reviewer's work email" type="email" required />
        </div>
        <Button type="submit" loading={pending} disabled={pending}>
          Send invitation
        </Button>
        {reviewer.status === 'todo' ? <SkipButton step="reviewer" /> : null}
      </form>
    </StepCard>
  )
}

function ReviewerInvited({
  reviewer,
}: {
  reviewer: Extract<OnboardingView['reviewer'], { status: 'done' }>
}) {
  switch (reviewer.invitation.status) {
    case 'joined':
      return <p className="text-muted-foreground text-sm">{reviewer.email} joined as Reviewer.</p>
    case 'pending': {
      const path = `/sign-up?invitation=${reviewer.invitation.id}`
      return (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">
            {reviewer.email} is invited as Reviewer and has not joined yet. Email isn&apos;t set up, so send
            them this link:
          </p>
          <code className="bg-muted text-foreground rounded-md px-2 py-1 text-xs break-all">{path}</code>
        </div>
      )
    }
  }
}

function RadarStep({ radar }: { radar: OnboardingView['radar'] }) {
  const [state, action, pending] = useActionState(chooseWatchesAction, { status: 'idle' })
  if (radar.status === 'done') {
    return (
      <StepCard title="Choose products to watch on the Radar" status="done">
        <p className="text-muted-foreground text-sm">Watching: {radar.topics.join(', ')}.</p>
      </StepCard>
    )
  }
  return (
    <StepCard title="Choose products to watch on the Radar" status={radar.status}>
      <p className="text-muted-foreground text-sm">
        We flag new FDA, FTC and platform publications about the products you watch.
      </p>
      <ActionError state={state} />
      <form action={action} className="flex flex-col gap-3">
        {radar.suggestions.length > 0 ? (
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="text-foreground mb-2 text-sm">From your Product Profile</legend>
            {radar.suggestions.map((topic) => (
              <label key={topic} className="text-foreground flex items-center gap-2">
                <input type="checkbox" name="topic" value={topic} defaultChecked /> {topic}
              </label>
            ))}
          </fieldset>
        ) : null}
        <Field
          id="otherTopics"
          name="other"
          label={
            radar.suggestions.length > 0 ? 'Other products (comma-separated)' : 'Products (comma-separated)'
          }
          placeholder="semaglutide, Wegovy"
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={pending} disabled={pending}>
            Watch these
          </Button>
          {radar.status === 'todo' ? <SkipButton step="radar" /> : null}
        </div>
      </form>
    </StepCard>
  )
}

function Finish({ finished }: { finished: boolean }) {
  const [state, action, pending] = useActionState(finishOnboardingAction, { status: 'idle' })
  return (
    <div className="flex flex-col gap-2 pt-2">
      <ActionError state={state} />
      <form action={action}>
        <Button type="submit" loading={pending} disabled={pending}>
          {finished ? 'Back to the dashboard' : 'Finish and go to the dashboard'}
        </Button>
      </form>
    </div>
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
