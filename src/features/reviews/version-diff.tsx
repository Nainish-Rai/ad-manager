import { fieldSpecsFor, type Channel } from '@/server/services/ads-fields'
import type { ReviewSnapshot, ReviewWorkspace } from '@/server/services/reviews-queries'
import { Card } from '@/ui/card'

import { diffWords } from './diff'

type FieldChange =
  | { kind: 'changed'; label: string; before: string; after: string }
  | { kind: 'added'; label: string; after: string }
  | { kind: 'removed'; label: string; before: string }

/** What changed since the previous Ad Version: copy word by word, the image and the Destination. */
export function VersionDiff({
  channel,
  version,
  previous,
}: {
  channel: Channel
  version: ReviewSnapshot
  previous: ReviewWorkspace['previous']
}) {
  if (previous.status === 'first_version') {
    return (
      <Card className="text-muted-foreground px-4 py-3">
        This is Ad Version 1, so there is no earlier Ad Version to compare with.
      </Card>
    )
  }
  const changes = fieldChanges(channel, previous, version)
  const imageChanged = previous.imagePath !== version.imagePath
  const destinationChanged = previous.destinationUrl !== version.destinationUrl
  if (changes.length === 0 && !imageChanged && !destinationChanged) {
    return (
      <Card className="text-muted-foreground px-4 py-3">
        Nothing changed since Ad Version {previous.number}.
      </Card>
    )
  }
  return (
    <Card className="flex flex-col gap-4 p-4">
      <p className="text-muted-foreground text-xs">
        Compared with Ad Version {previous.number}. <span className="bg-(--ok-tint) px-1">Added</span>{' '}
        <span className="bg-(--fail-tint) px-1 line-through">removed</span>
      </p>
      {changes.map((change) => (
        <FieldDiff key={change.label} change={change} />
      ))}
      {imageChanged ? <p className="text-foreground text-sm">The image changed.</p> : null}
      {destinationChanged ? (
        <p className="text-foreground text-sm">
          Destination: {previous.destinationUrl ?? 'none'} → {version.destinationUrl ?? 'none'}
        </p>
      ) : null}
    </Card>
  )
}

function fieldChanges(channel: Channel, before: ReviewSnapshot, after: ReviewSnapshot): FieldChange[] {
  return fieldSpecsFor(channel).flatMap((spec): FieldChange[] => {
    const was = before.fields[spec.key] ?? ''
    const now = after.fields[spec.key] ?? ''
    if (was === now) return []
    if (!was) return [{ kind: 'added', label: spec.label, after: now }]
    if (!now) return [{ kind: 'removed', label: spec.label, before: was }]
    return [{ kind: 'changed', label: spec.label, before: was, after: now }]
  })
}

function FieldDiff({ change }: { change: FieldChange }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">
        {change.label}
        {change.kind === 'added' ? ' (new field)' : change.kind === 'removed' ? ' (removed)' : ''}
      </p>
      <p className="text-foreground text-sm whitespace-pre-wrap">
        <DiffText change={change} />
      </p>
    </div>
  )
}

function DiffText({ change }: { change: FieldChange }) {
  switch (change.kind) {
    case 'added':
      return <ins className="bg-(--ok-tint) no-underline">{change.after}</ins>
    case 'removed':
      return <del className="bg-(--fail-tint)">{change.before}</del>
    case 'changed':
      return (
        <>
          {diffWords(change.before, change.after).map((part, index) => {
            switch (part.kind) {
              case 'same':
                return <span key={index}>{part.text}</span>
              case 'added':
                return (
                  <ins key={index} className="bg-(--ok-tint) no-underline">
                    {part.text}
                  </ins>
                )
              case 'removed':
                return (
                  <del key={index} className="bg-(--fail-tint)">
                    {part.text}
                  </del>
                )
            }
          })}
        </>
      )
  }
}
