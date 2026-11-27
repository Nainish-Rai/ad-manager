'use client'

import { useActionState, type ReactNode } from 'react'

import type { SourceDocumentSummary } from '@/server/services/claims'
import { Button } from '@/ui/button'
import { Field } from '@/ui/field'

import { Notice } from '../shared/notice'
import {
  createApprovedClaimAction,
  retireApprovedClaimAction,
  updateApprovedClaimAction,
  uploadSourceDocumentAction,
  type FormState,
} from './actions'
import { FileField, SelectField, TextAreaField } from './controls'
import { SOURCE_DOCUMENT_KIND_LABELS } from './labels'

const IDLE: FormState = { status: 'idle' }

export function UploadSourceDocumentForm({ brandId }: { brandId: string }) {
  const [state, action, pending] = useActionState(uploadSourceDocumentAction, IDLE)
  return (
    // Keyed by save time so a successful upload clears the form.
    <form key={savedKey(state)} action={action} className="flex flex-col gap-4">
      <FormNotice state={state} saved="Document uploaded and its text extracted." />
      <input type="hidden" name="brandId" value={brandId} />
      <Field
        label="Title"
        id="document-title"
        name="title"
        required
        placeholder="Prescribing information, 2026"
      />
      <SelectField label="Kind" id="document-kind" name="kind" defaultValue="prescribing_information">
        {Object.entries(SOURCE_DOCUMENT_KIND_LABELS).map(([kind, label]) => (
          <option key={kind} value={kind}>
            {label}
          </option>
        ))}
      </SelectField>
      <FileField
        label="PDF"
        id="document-file"
        name="file"
        accept="application/pdf,.pdf"
        required
        hint="A text-based PDF up to 25 MB. Scans without text can't be used."
      />
      <div>
        <Button type="submit" loading={pending} disabled={pending}>
          Upload document
        </Button>
      </div>
    </form>
  )
}

type ApprovedClaimValues = {
  approvedClaimId: string
  text: string
  sourceDocumentId: string
  sourcePage: number
}

/** Create a new Approved Claim, or (with `editing`) supersede an existing one. */
export function ApprovedClaimForm({
  brandId,
  documents,
  editing,
}: {
  brandId: string
  documents: readonly SourceDocumentSummary[]
  editing?: ApprovedClaimValues
}) {
  const [state, action, pending] = useActionState(
    editing ? updateApprovedClaimAction : createApprovedClaimAction,
    IDLE,
  )
  const prefix = editing ? `edit-${editing.approvedClaimId}` : 'new-claim'
  return (
    <form key={editing ? undefined : savedKey(state)} action={action} className="flex flex-col gap-4">
      <FormNotice state={state} saved={editing ? 'Approved Claim updated.' : 'Approved Claim created.'} />
      {editing ? (
        <input type="hidden" name="approvedClaimId" value={editing.approvedClaimId} />
      ) : (
        <input type="hidden" name="brandId" value={brandId} />
      )}
      <TextAreaField
        label="Claim"
        id={`${prefix}-text`}
        name="text"
        required
        defaultValue={editing?.text}
        placeholder="In a 68-week study, adults lost an average of 15% of their body weight."
      />
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <SelectField
          label="Source document"
          id={`${prefix}-document`}
          name="sourceDocumentId"
          required
          defaultValue={editing?.sourceDocumentId}
        >
          {documents.map((document) => (
            <option key={document.id} value={document.id}>
              {document.title} ({document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'})
            </option>
          ))}
        </SelectField>
        <Field
          label="Page"
          id={`${prefix}-page`}
          name="sourcePage"
          type="number"
          min={1}
          required
          defaultValue={editing?.sourcePage ?? 1}
        />
      </div>
      <div>
        <Button type="submit" loading={pending} disabled={pending}>
          {editing ? 'Save changes' : 'Create Approved Claim'}
        </Button>
      </div>
    </form>
  )
}

export function RetireApprovedClaimButton({ approvedClaimId }: { approvedClaimId: string }) {
  const [state, action, pending] = useActionState(retireApprovedClaimAction, IDLE)
  return (
    <form action={action} className="flex flex-col items-end gap-2">
      {state.status === 'error' ? <FormNotice state={state} saved="" /> : null}
      <input type="hidden" name="approvedClaimId" value={approvedClaimId} />
      <Button type="submit" variant="ghost" size="sm" loading={pending} disabled={pending}>
        Retire
      </Button>
    </form>
  )
}

function FormNotice({ state, saved }: { state: FormState; saved: ReactNode }) {
  switch (state.status) {
    case 'idle':
      return null
    case 'error':
      return (
        <Notice tone="destructive">
          <span className="font-medium">{state.message.title}</span> {state.message.action}
        </Notice>
      )
    case 'saved':
      return <Notice tone="info">{saved}</Notice>
  }
}

function savedKey(state: FormState): string {
  return state.status === 'saved' ? String(state.at) : 'form'
}
