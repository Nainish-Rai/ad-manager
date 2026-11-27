import Link from 'next/link'

import {
  CHANNEL_LABELS,
  fieldLabel,
  fieldSpecsFor,
  type AdFields,
  type Channel,
} from '@/server/services/ads-fields'
import type { FindingView } from '@/server/services/ads-queries'
import type { ReviewCheck, ReviewDestination, ReviewWorkspace } from '@/server/services/reviews-queries'
import { LAYERS, type Layer } from '@/server/domain/verdict'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { AdStateBadge } from '../ads/ad-state-badge'
import { CoverageNote, FindingList, LAYER_LABELS, VerdictPerLayer } from '../findings'
import { AsyncView, type AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import { NO_DISMISSAL_SLOTS, type DismissalSlots } from './dismissals/dismissal-slots'
import { ReviewDecisionPanel } from './review-decision-panel'
import { ReviewOutcomeCard } from './review-outcome-card'
import { VersionDiff } from './version-diff'

/** The review screen: one Ad Version, its Findings by Layer, Justifications, Destination and the decision. */
export function ReviewScreen({
  state,
  retry,
  dismissal = NO_DISMISSAL_SLOTS,
}: {
  state: AsyncState<ReviewWorkspace>
  retry?: React.ReactNode
  /** Dismiss beside each Finding and who dismissed it (#15). */
  dismissal?: DismissalSlots
}) {
  const data = state.status === 'success' || state.status === 'stale' ? state.data : undefined
  return (
    <Screen
      title={data ? data.version.title : 'Review'}
      description={
        data
          ? `${data.ad.brandName} · ${CHANNEL_LABELS[data.ad.channel]} · Ad Version ${data.version.number} by ${data.version.authorName}`
          : 'Decide on one Ad Version.'
      }
    >
      <AsyncView
        state={state}
        empty={{ title: 'Ad Version not found', detail: 'It may have been removed.' }}
        retry={
          retry ?? (
            <Button
              variant="outline"
              className="self-start"
              nativeButton={false}
              render={<Link href="/reviews" />}
            >
              Back to the review queue
            </Button>
          )
        }
      >
        {(workspace) => <ReviewLayout workspace={workspace} dismissal={dismissal} />}
      </AsyncView>
    </Screen>
  )
}

function ReviewLayout({ workspace, dismissal }: { workspace: ReviewWorkspace; dismissal: DismissalSlots }) {
  const { ad, version } = workspace
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-6">
        <Section title={`Ad Version ${version.number}`}>
          <AdVersionCard channel={ad.channel} fields={version.fields} imagePath={version.imagePath} />
        </Section>
        <Section title="Changes">
          <VersionDiff channel={ad.channel} version={version} previous={workspace.previous} />
        </Section>
        <Section title="Findings by Layer">
          <FindingsByLayer
            check={workspace.check}
            channel={ad.channel}
            fields={version.fields}
            dismissal={dismissal}
          />
        </Section>
        <Section title="Destination">
          <DestinationSummary destination={workspace.destination} dismissal={dismissal} />
        </Section>
        <Section title="Review history">
          {workspace.outcomes.length > 0 ? (
            workspace.outcomes.map((outcome) => (
              <ReviewOutcomeCard key={outcome.reviewId} outcome={outcome} />
            ))
          ) : (
            <Card className="text-muted-foreground px-4 py-3">No earlier Reviews on this Ad.</Card>
          )}
        </Section>
      </div>
      <aside className="flex flex-col gap-4">
        <Card className="flex flex-col gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <AdStateBadge state={ad.state} />
            <span className="text-muted-foreground text-xs">Ad Version {version.number}</span>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <Link href={`/ads/${ad.id}`} className="text-foreground hover:underline">
              Open the Ad
            </Link>
            <Link href={`/ads/${ad.id}/audit`} className="text-foreground hover:underline">
              Audit trail
            </Link>
          </div>
        </Card>
        <DecisionArea workspace={workspace} />
      </aside>
    </div>
  )
}

/** What the Reviewer can do here: decide, read the decision already made, or why they can't. */
function DecisionArea({ workspace }: { workspace: ReviewWorkspace }) {
  const { currency, decision, version, ad } = workspace
  if (currency.status === 'superseded') {
    const message = messages.reviews.stale_version
    const href =
      currency.currentState === 'in_review' ? `/reviews/${currency.currentAdVersionId}` : `/ads/${ad.id}`
    return (
      <div className="flex flex-col gap-2">
        <Notice tone="warning">
          <span className="font-medium">
            This Ad Version was superseded by Ad Version {currency.currentNumber}.
          </span>{' '}
          {message.action}
        </Notice>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          nativeButton={false}
          render={<Link href={href} />}
        >
          Open Ad Version {currency.currentNumber}
        </Button>
      </div>
    )
  }
  switch (decision.status) {
    case 'open':
      return <ReviewDecisionPanel adVersionId={version.id} actions={decision.actions} />
    case 'denied': {
      const decided = workspace.outcomes.find((outcome) => outcome.adVersionId === version.id)
      if (decided && decision.reason !== 'author_cannot_review') {
        return (
          <div className="flex flex-col gap-2">
            <h2 className="text-foreground font-medium">Decision</h2>
            <ReviewOutcomeCard outcome={decided} />
          </div>
        )
      }
      const message = messages.reviews[decision.reason]
      return (
        <Notice tone={decision.reason === 'author_cannot_review' ? 'warning' : 'info'}>
          <span className="font-medium">{message.title}</span> {message.action}
        </Notice>
      )
    }
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-foreground font-medium">{title}</h2>
      {children}
    </section>
  )
}

function AdVersionCard({
  channel,
  fields,
  imagePath,
}: {
  channel: Channel
  fields: AdFields
  imagePath: string | null
}) {
  const filled = fieldSpecsFor(channel).filter((spec) => fields[spec.key])
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row">
      {imagePath ? (
        // eslint-disable-next-line @next/next/no-img-element -- private uploads behind auth; no optimizer
        <img
          src={`/api/${imagePath}`}
          alt="Ad image"
          className="bg-muted size-40 shrink-0 rounded-lg object-contain"
        />
      ) : null}
      <dl className="flex min-w-0 flex-1 flex-col gap-3">
        {filled.map((spec) => (
          <div key={spec.key} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-xs">{spec.label}</dt>
            <dd className="text-foreground text-sm whitespace-pre-wrap">{fields[spec.key]}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function FindingsByLayer({
  check,
  channel,
  fields,
  dismissal,
}: {
  check: ReviewCheck
  channel: Channel
  fields: AdFields
  dismissal: DismissalSlots
}) {
  switch (check.status) {
    case 'not_checked':
      return (
        <Notice tone="warning">
          This Ad Version has no completed full Check, so there are no Findings to weigh. Treat it as
          unchecked.
        </Notice>
      )
    case 'completed':
      return (
        <Card className="flex flex-col gap-4 p-4">
          <VerdictPerLayer verdicts={check.verdicts} overall={check.overallVerdict} />
          <CoverageNote coverage={check.coverage} />
          {LAYERS.map((layer) => (
            <LayerFindings
              key={layer}
              layer={layer}
              findings={check.findings.filter((finding) => finding.layer === layer)}
              complete={check.completeness === 'complete' && check.coverage.length > 0}
              channel={channel}
              fields={fields}
              dismissal={dismissal}
            />
          ))}
        </Card>
      )
  }
}

function LayerFindings({
  layer,
  findings,
  complete,
  channel,
  fields,
  dismissal,
}: {
  layer: Layer
  findings: readonly FindingView[]
  complete: boolean
  channel: Channel
  fields: AdFields
  dismissal: DismissalSlots
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-foreground text-sm font-medium">
        {LAYER_LABELS[layer]} ({findings.length})
      </h3>
      {findings.length > 0 ? (
        <FindingList
          findings={findings}
          sourceFor={(finding) =>
            finding.span.source === 'ad_field'
              ? { label: fieldLabel(channel, finding.span.field), text: fields[finding.span.field] ?? '' }
              : undefined
          }
          renderActions={dismissal.renderAction}
          renderBody={(finding) => (
            <>
              <JustificationNote finding={finding} />
              {dismissal.renderNote(finding)}
            </>
          )}
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          {complete
            ? `No ${LAYER_LABELS[layer]} Findings. Every check ran.`
            : `No ${LAYER_LABELS[layer]} Findings in the checks that ran. See the coverage note above.`}
        </p>
      )}
    </div>
  )
}

function JustificationNote({ finding }: { finding: FindingView }) {
  if (finding.justification.status === 'given') {
    return (
      <p className="text-foreground bg-muted rounded-lg px-3 py-2 text-sm">
        <span className="text-muted-foreground">Marketer’s Justification: </span>
        {finding.justification.text}
      </p>
    )
  }
  if (finding.state === 'open' && (finding.displaySeverity === 'S2' || finding.displaySeverity === 'S3')) {
    return <p className="text-muted-foreground text-xs">No Justification given.</p>
  }
  return null
}

function DestinationSummary({
  destination,
  dismissal,
}: {
  destination: ReviewDestination
  dismissal: DismissalSlots
}) {
  switch (destination.status) {
    case 'none':
      return <Card className="text-muted-foreground px-4 py-3">This Ad Version has no Destination.</Card>
    case 'not_checked':
      return (
        <Notice tone="warning">
          {destination.url} was not checked: this Ad Version has no completed full Check.
        </Notice>
      )
    case 'checked': {
      const ran =
        destination.coverage.length > 0 && destination.coverage.every((entry) => entry.status === 'ran')
      return (
        <Card className="flex flex-col gap-3 p-4">
          <p className="text-foreground text-sm break-all">{destination.url}</p>
          {destination.coverage.length > 0 && !ran ? <CoverageNote coverage={destination.coverage} /> : null}
          {destination.findings.length > 0 ? (
            <FindingList
              findings={destination.findings}
              renderActions={dismissal.renderAction}
              renderBody={dismissal.renderNote}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              {ran
                ? 'No Findings on the Destination page.'
                : 'No Destination Findings, but the page was not fully checked.'}
            </p>
          )}
        </Card>
      )
    }
  }
}
