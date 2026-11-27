import type { OnboardingView } from '@/server/services/onboarding'
import { Card } from '@/ui/card'

import { profileCheckLabels } from '../settings/copy'
import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { CheckSummary } from './check-summary'
import { FindingsList } from './findings-list'
import { NextSteps } from './next-steps'
import { ProfileStep } from './profile-step'
import { ScanStep } from './scan-step'

export function OnboardingScreen({ state }: { state: AsyncState<OnboardingView> }) {
  return (
    <Screen
      title="Your first Check"
      description="We check your homepage first, then your Product Profile switches on the checks that need it."
    >
      <AsyncView
        state={state}
        empty={{
          title: 'Onboarding has not started',
          detail: 'Enter your company website to see your first Check in under a minute.',
        }}
      >
        {(view) => <Onboarding view={view} />}
      </AsyncView>
    </Screen>
  )
}

function Onboarding({ view }: { view: OnboardingView }) {
  switch (view.scan.status) {
    case 'not_started':
      return <ScanStep website={view.website} />
    case 'failed':
      return <ScanStep website={view.website} failure={view.scan} />
    case 'checked':
      return <Checked view={view} scan={view.scan} />
  }
}

function Checked({
  view,
  scan,
}: {
  view: OnboardingView
  scan: Extract<OnboardingView['scan'], { status: 'checked' }>
}) {
  const { profile, recheck } = view
  return (
    <div className="flex flex-col gap-6">
      {recheck.status === 'done' ? <RecheckResult recheck={recheck} /> : null}
      <section className="flex flex-col gap-3" aria-labelledby="check-heading">
        <h2 id="check-heading" className="text-foreground text-base font-medium">
          {recheck.status === 'done' ? 'Your Check, run again' : 'Your first Check'}
        </h2>
        <CheckSummary check={recheck.status === 'done' ? recheck.check : scan.check} source={scan.source} />
      </section>
      <ProfileSection profile={profile} />
      {profile.status === 'needed' ? null : (
        <NextSteps
          claims={view.claims}
          reviewer={view.reviewer}
          radar={view.radar}
          finished={view.finished}
        />
      )}
    </div>
  )
}

function ProfileSection({ profile }: { profile: OnboardingView['profile'] }) {
  switch (profile.status) {
    case 'not_needed':
    case 'confirmed':
      return null
    case 'needed':
    case 'skipped':
      return (
        <ProfileStep
          brandId={profile.brandId}
          version={profile.version}
          skippedChecks={profile.skippedChecks}
          skipped={profile.status === 'skipped'}
        />
      )
  }
}

/** What confirming the Product Profile switched on, and the Findings those checks added. */
function RecheckResult({ recheck }: { recheck: Extract<OnboardingView['recheck'], { status: 'done' }> }) {
  const { newlyEnabled, newFindings } = recheck
  const names = newlyEnabled.map((id) => profileCheckLabels[id as keyof typeof profileCheckLabels] ?? id)
  return (
    <section className="flex flex-col gap-3" aria-labelledby="recheck-heading">
      <Card className="flex flex-col gap-2 p-4">
        <h2 id="recheck-heading" className="text-foreground text-base font-medium">
          Product Profile confirmed: {newlyEnabled.length} {newlyEnabled.length === 1 ? 'check' : 'checks'}{' '}
          now run
        </h2>
        {names.length > 0 ? (
          <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-sm">
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-muted-foreground text-sm">
          {newFindings.length === 0
            ? 'They found nothing new.'
            : `They found ${newFindings.length} new ${newFindings.length === 1 ? 'Finding' : 'Findings'}:`}
        </p>
      </Card>
      {newFindings.length > 0 ? <FindingsList findings={newFindings} /> : null}
    </section>
  )
}
