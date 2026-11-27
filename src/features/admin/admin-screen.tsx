import type { ReactNode } from 'react'

import type {
  DecidedView,
  DiffLine,
  DraftableUpdateView,
  PackView,
  QueueItemView,
  RecheckRunView,
  RuleChangeAdmin,
} from '@/server/services/rules-queries'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'

import { AdStateBadge } from '../ads/ad-state-badge'
import { AutoRefresh } from '../radar/auto-refresh'
import { formatDate, formatDateTime } from '../radar/format'
import { AsyncView, EmptyState, type AsyncState } from '../shared/async-view'
import { messages } from '../shared/messages'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import {
  ACTION_LABELS,
  AUTHORITY_LABELS,
  POLICY_FLAG_LABELS,
  RECHECK_STATE_COPY,
  SOURCE_LABELS,
  TRIGGER_LABELS,
} from './copy'
import { DecisionForms, DraftChangesButton, PolicyFlagToggle, ResumeRecheckButton } from './forms'

export function AdminScreen({ state, retry }: { state: AsyncState<RuleChangeAdmin>; retry?: ReactNode }) {
  return (
    <Screen
      title="Rule changes"
      description="AI-drafted Rule changes waiting for approval. Approving one bumps the Rule Pack version and re-checks every Approved Ad."
    >
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No Rule changes waiting',
          detail: 'Rule changes drafted from Regulatory Updates appear here for approval.',
        }}
      >
        {(admin) => <AdminSections admin={admin} />}
      </AsyncView>
    </Screen>
  )
}

function AdminSections({ admin }: { admin: RuleChangeAdmin }) {
  const working =
    admin.recheckRuns.some((run) => run.state === 'running') ||
    admin.updates.some((update) => update.draft.status === 'drafting')
  return (
    <div className="flex flex-col gap-8">
      {working ? <AutoRefresh /> : null}
      {admin.recheckRuns.length > 0 ? (
        <Section title="Re-checks of Approved Ads">
          {admin.recheckRuns.map((run) => (
            <RecheckRunCard key={run.id} run={run} />
          ))}
        </Section>
      ) : null}
      <Section title={`Queue (${admin.queue.length})`}>
        {admin.queue.length === 0 ? (
          <EmptyState
            copy={{
              title: 'No Rule changes waiting',
              detail:
                'Rule changes drafted from Regulatory Updates appear here for approval. Draft from an update below, or wait for the next ingest.',
            }}
          />
        ) : (
          admin.queue.map((item) => <QueueCard key={item.id} item={item} />)
        )}
      </Section>
      <Section title="Rule Packs and Policy Flags">
        <div className="grid gap-3 sm:grid-cols-2">
          {admin.packs.map((pack) => (
            <PackCard key={pack.id} pack={pack} />
          ))}
        </div>
      </Section>
      <Section title="Draft from Regulatory Updates">
        {admin.updates.length === 0 ? (
          <EmptyState
            copy={{
              title: 'No Regulatory Updates yet',
              detail: 'Run the ingest on the Radar; new updates are drafted automatically after each run.',
            }}
          />
        ) : (
          <Card className="divide-border flex flex-col divide-y">
            {admin.updates.map((update) => (
              <UpdateRow key={update.id} update={update} />
            ))}
          </Card>
        )}
      </Section>
      {admin.decided.length > 0 ? (
        <Section title="Recently decided">
          <Card className="divide-border flex flex-col divide-y">
            {admin.decided.map((decided) => (
              <DecidedRow key={decided.id} decided={decided} />
            ))}
          </Card>
        </Section>
      ) : null}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-foreground text-base font-medium">{title}</h2>
      {children}
    </section>
  )
}

function QueueCard({ item }: { item: QueueItemView }) {
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{AUTHORITY_LABELS[item.authority]}</Badge>
        {item.proposal.status === 'valid' ? (
          <Badge variant="info">{ACTION_LABELS[item.proposal.action]}</Badge>
        ) : null}
        <span className="text-muted-foreground text-sm">Drafted {formatDateTime(item.createdAt)}</span>
      </div>
      {item.update.status === 'linked' ? (
        <p className="text-muted-foreground text-sm">
          From {SOURCE_LABELS[item.update.update.source]}:{' '}
          <a
            href={item.update.update.url}
            target="_blank"
            rel="noreferrer"
            className="text-foreground underline underline-offset-2"
          >
            {item.update.update.title}
          </a>
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">Not linked to a Regulatory Update.</p>
      )}
      {item.pack.status === 'stale' ? (
        <Notice tone="info">
          Drafted against version {item.pack.draftedVersion}; the {AUTHORITY_LABELS[item.authority]} Rule Pack
          is now version {item.pack.currentVersion}. The diff below is against the current version.
        </Notice>
      ) : null}
      <ProposalBody item={item} />
    </Card>
  )
}

function ProposalBody({ item }: { item: QueueItemView }) {
  const { proposal } = item
  if (proposal.status === 'invalid') {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="warning">
          <span className="font-medium">{messages.rules.rule_change_invalid.title}</span>{' '}
          {messages.rules.rule_change_invalid.action}
        </Notice>
        <DecisionForms ruleChangeId={item.id} authority={item.authority} canApprove={false} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <p className="text-foreground font-medium">{proposal.title}</p>
        <p className="text-muted-foreground font-mono text-xs">{proposal.ruleCode}</p>
      </div>
      {proposal.rationale.status === 'given' ? (
        <p className="text-foreground text-sm">{proposal.rationale.text}</p>
      ) : null}
      <Diff lines={proposal.diff} />
      {proposal.applies.status === 'blocked' ? (
        <Notice tone="warning">
          <span className="font-medium">{messages.rules[proposal.applies.reason].title}</span>{' '}
          {messages.rules[proposal.applies.reason].action}
        </Notice>
      ) : null}
      <DecisionForms
        ruleChangeId={item.id}
        authority={item.authority}
        canApprove={proposal.applies.status === 'ok'}
      />
    </div>
  )
}

function Diff({ lines }: { lines: DiffLine[] }) {
  return (
    <dl className="border-border flex flex-col overflow-hidden rounded-lg border font-mono text-xs">
      {lines.map((line, index) => (
        <div key={index} className="border-border grid grid-cols-[8rem_1fr] border-b last:border-b-0">
          <dt className="text-muted-foreground bg-muted px-2 py-1.5">{line.field}</dt>
          <dd className="flex flex-col">
            <DiffChangeView line={line} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

const ADDED = 'bg-[color-mix(in_oklab,var(--success)_10%,var(--background))] px-2 py-1.5'
const REMOVED = 'bg-[color-mix(in_oklab,var(--destructive)_10%,var(--background))] px-2 py-1.5 line-through'

function DiffChangeView({ line }: { line: DiffLine }) {
  switch (line.change.status) {
    case 'added':
      return <span className={ADDED}>+ {line.change.after}</span>
    case 'removed':
      return <span className={REMOVED}>− {line.change.before}</span>
    case 'changed':
      return (
        <>
          <span className={REMOVED}>− {line.change.before}</span>
          <span className={ADDED}>+ {line.change.after}</span>
        </>
      )
  }
}

function PackCard({ pack }: { pack: PackView }) {
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{AUTHORITY_LABELS[pack.authority]}</Badge>
        <Badge variant="secondary">Version {pack.version}</Badge>
        <span className="text-muted-foreground text-sm">
          {pack.ruleCount} {pack.ruleCount === 1 ? 'Rule' : 'Rules'}
        </span>
      </div>
      <p className="text-foreground text-sm">{pack.name}</p>
      {pack.flags.length === 0 ? (
        <p className="text-muted-foreground text-sm">No Policy Flags on this pack.</p>
      ) : (
        pack.flags.map((flag) => (
          <div key={flag.key} className="border-border flex flex-col gap-2 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-foreground text-sm font-medium">
                {POLICY_FLAG_LABELS[flag.key] ?? flag.key}
              </span>
              <Badge variant={flag.enabled ? 'success' : 'secondary'}>{flag.enabled ? 'On' : 'Off'}</Badge>
            </div>
            <p className="text-muted-foreground text-sm">{flag.description}</p>
            <PolicyFlagToggle
              rulePackId={pack.id}
              authority={pack.authority}
              flagKey={flag.key}
              enabled={flag.enabled}
            />
          </div>
        ))
      )}
    </Card>
  )
}

function RecheckRunCard({ run }: { run: RecheckRunView }) {
  const copy = RECHECK_STATE_COPY[run.state]
  return (
    <Card className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={copy.tone}>{copy.label}</Badge>
        <span className="text-foreground text-sm">
          {AUTHORITY_LABELS[run.authority]} Rule Pack version {run.version}
        </span>
        <span className="text-muted-foreground text-sm">
          after {TRIGGER_LABELS[run.trigger]} · {formatDateTime(run.startedAt)}
        </span>
      </div>
      <RecheckSummary run={run} />
      {run.flaggedAds.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {run.flaggedAds.map((ad) => (
            <li key={ad.adId} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {/* Ads belong to customer Organizations our operator is not a member of: no links. */}
                <span className="text-foreground">{ad.label}</span>
                <span className="text-muted-foreground">{ad.organizationName}</span>
                <AdStateBadge state={ad.currentState} />
              </div>
              <p className="text-muted-foreground text-sm">
                New: {ad.newFindings.map((finding) => `${finding.ruleCode} “${finding.text}”`).join(', ')}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {run.state === 'interrupted' || run.state === 'failed' ? (
        <ResumeRecheckButton recheckRunId={run.id} />
      ) : null}
    </Card>
  )
}

function RecheckSummary({ run }: { run: RecheckRunView }) {
  const { counts } = run
  if (run.scope.status === 'no_finding_changes') {
    return (
      <p className="text-muted-foreground text-sm">
        This change cannot add Findings (a Precedent link or a retired Rule), so no Approved Ad needed a
        re-check.
      </p>
    )
  }
  const checked = `${counts.checked} Approved ${counts.checked === 1 ? 'Ad' : 'Ads'} re-checked`
  switch (run.state) {
    case 'running':
      return <p className="text-muted-foreground text-sm">{checked} so far…</p>
    case 'interrupted':
      return (
        <p className="text-muted-foreground text-sm">
          {checked} before the server stopped. Resume to check the rest; Ads already checked are not checked
          again.
        </p>
      )
    case 'failed':
      return (
        <p className="text-muted-foreground text-sm">
          The re-check stopped after {checked.toLowerCase()}. Resume to try again.
        </p>
      )
    case 'completed':
    case 'completed_with_failures':
      return (
        <div className="flex flex-col gap-1 text-sm">
          {counts.flagged > 0 ? (
            <p className="text-foreground">
              <Badge variant="warning">{counts.flagged} moved to Needs re-review</Badge> {checked}; each was
              then re-checked through the normal Verdict.
            </p>
          ) : (
            <p className="text-foreground">
              <Badge variant="success">No Approved Ads affected</Badge> {checked}.
            </p>
          )}
          {counts.failed > 0 ? (
            <p className="text-muted-foreground">
              {counts.failed} could not be checked (the Check failed); they stay Approved. Resume is not
              needed: the next bump checks them again.
            </p>
          ) : null}
          {counts.skipped > 0 ? (
            <p className="text-muted-foreground">
              {counts.skipped} changed while being checked (edited by their author) and were left as they are.
            </p>
          ) : null}
        </div>
      )
  }
}

function UpdateRow({ update }: { update: DraftableUpdateView }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{SOURCE_LABELS[update.source]}</Badge>
          <span className="text-muted-foreground text-sm">{formatDate(update.publishedAt)}</span>
          <DraftStatusBadge update={update} />
        </div>
        <a
          href={update.url}
          target="_blank"
          rel="noreferrer"
          className="text-foreground text-sm underline-offset-2 hover:underline"
        >
          {update.title}
        </a>
        {update.draft.status === 'failed' ? (
          <p className="text-muted-foreground text-sm">
            {messages.rules[update.draft.reason].title} {messages.rules[update.draft.reason].action}
          </p>
        ) : null}
      </div>
      <DraftChangesButton regulatoryUpdateId={update.id} drafting={update.draft.status === 'drafting'} />
    </div>
  )
}

function DraftStatusBadge({ update }: { update: DraftableUpdateView }) {
  switch (update.draft.status) {
    case 'not_drafted':
      return <Badge variant="secondary">Not drafted</Badge>
    case 'drafting':
      return <Badge variant="info">Drafting…</Badge>
    case 'drafted':
      return (
        <Badge variant="info">
          {update.draft.count} {update.draft.count === 1 ? 'change' : 'changes'} drafted
        </Badge>
      )
    case 'no_changes':
      return <Badge variant="secondary">No changes needed</Badge>
    case 'failed':
      return <Badge variant="destructive">Draft failed</Badge>
  }
}

function DecidedRow({ decided }: { decided: DecidedView }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={decided.state === 'approved' ? 'success' : 'secondary'}>
          {decided.state === 'approved' ? 'Approved' : 'Rejected'}
        </Badge>
        <Badge variant="outline">{AUTHORITY_LABELS[decided.authority]}</Badge>
        <span className="text-foreground">{decided.title}</span>
        <span className="text-muted-foreground">
          by {decided.decidedBy}, {formatDateTime(decided.decidedAt)}
        </span>
      </div>
      {decided.reason.status === 'given' ? (
        <p className="text-muted-foreground text-sm">Reason: {decided.reason.text}</p>
      ) : null}
    </div>
  )
}
