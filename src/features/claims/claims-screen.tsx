import Link from 'next/link'
import type { ReactNode } from 'react'

import type { ApprovedClaimSummary, ClaimsLibrary, SourceDocumentSummary } from '@/server/services/claims'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Card } from '@/ui/card'

import { AsyncView, EmptyState, type AsyncState } from '../shared/async-view'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import { ApprovedClaimForm, RetireApprovedClaimButton, UploadSourceDocumentForm } from './claims-forms'
import { ClaimsPreview } from './claims-preview'
import { SOURCE_DOCUMENT_KIND_LABELS } from './labels'

export type ClaimsLibraryReady = Extract<ClaimsLibrary, { status: 'ready' }>

export function ClaimsScreen({
  state = { status: 'loading' },
  retry,
}: {
  state?: AsyncState<ClaimsLibraryReady>
  retry?: ReactNode
}) {
  return (
    <Screen title="Claims" description="Source documents and the Approved Claims each Brand may make.">
      <AsyncView
        state={state}
        retry={retry}
        empty={{
          title: 'No Brands yet',
          detail: 'Approved Claims belong to a Brand. An Admin creates Brands in Settings.',
          action: (
            <Button variant="outline" nativeButton={false} render={<Link href="/settings" />}>
              Go to Settings
            </Button>
          ),
        }}
      >
        {(library) => <ClaimsLibraryView library={library} />}
      </AsyncView>
    </Screen>
  )
}

function ClaimsLibraryView({ library }: { library: ClaimsLibraryReady }) {
  const { brand, documents, approvedClaims, canEdit } = library
  return (
    <div className="flex flex-col gap-8">
      <BrandPicker library={library} />
      {canEdit ? null : (
        <Notice tone="info">Only Admins can upload source documents and create Approved Claims.</Notice>
      )}
      <Section
        title="Source documents"
        detail="Prescribing information, studies and safety information for this Brand."
      >
        {documents.length === 0 ? (
          <EmptyState
            copy={{
              title: 'No source documents yet',
              detail: canEdit
                ? 'Upload a PDF below; every Approved Claim cites a page in one.'
                : 'An Admin uploads the PDFs Approved Claims cite.',
            }}
          />
        ) : (
          <DocumentList documents={documents} />
        )}
        {canEdit ? (
          <Card className="px-5 py-4">
            <UploadSourceDocumentForm brandId={brand.id} />
          </Card>
        ) : null}
      </Section>
      <Section
        title="Approved Claims"
        detail="What this Brand may say, each tied to the page that supports it."
      >
        {approvedClaims.length === 0 ? (
          <EmptyState
            copy={{
              title: 'No Approved Claims yet',
              detail: 'Until there are some, the claims check is skipped for this Brand’s Ads.',
            }}
          />
        ) : (
          <ApprovedClaimList
            claims={approvedClaims}
            documents={documents}
            brandId={brand.id}
            canEdit={canEdit}
          />
        )}
        {canEdit ? (
          <Card className="px-5 py-4">
            {documents.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Upload a source document first to create an Approved Claim.
              </p>
            ) : (
              <ApprovedClaimForm brandId={brand.id} documents={documents} />
            )}
          </Card>
        ) : null}
      </Section>
      <Section
        title="Check ad text"
        detail="See which Approved Claim and source page supports each Claim, and which Claims are unsubstantiated."
      >
        <Card className="px-5 py-4">
          <ClaimsPreview brandId={brand.id} />
        </Card>
      </Section>
    </div>
  )
}

function BrandPicker({ library }: { library: ClaimsLibraryReady }) {
  return (
    <nav aria-label="Brand" className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground text-sm">Brand</span>
      {library.brands.map((option) => (
        <Button
          key={option.id}
          size="sm"
          variant={option.id === library.brand.id ? 'secondary' : 'ghost'}
          aria-current={option.id === library.brand.id ? 'page' : undefined}
          nativeButton={false}
          render={<Link href={`/claims?brand=${option.id}`} />}
        >
          {option.name}
        </Button>
      ))}
    </nav>
  )
}

function Section({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <header>
        <h2 className="text-foreground text-base font-medium">{title}</h2>
        <p className="text-muted-foreground text-sm">{detail}</p>
      </header>
      {children}
    </section>
  )
}

function DocumentList({ documents }: { documents: readonly SourceDocumentSummary[] }) {
  return (
    <Card className="divide-y">
      {documents.map((document) => (
        <div key={document.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div>
            <p className="text-foreground">{document.title}</p>
            <p className="text-muted-foreground text-xs">
              {document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'} ·{' '}
              {formatSize(document.sizeBytes)} · uploaded by {document.uploadedByName} on{' '}
              {document.uploadedAt.toLocaleDateString('en-US')}
            </p>
          </div>
          <Badge>{SOURCE_DOCUMENT_KIND_LABELS[document.kind]}</Badge>
        </div>
      ))}
    </Card>
  )
}

function ApprovedClaimList({
  claims,
  documents,
  brandId,
  canEdit,
}: {
  claims: readonly ApprovedClaimSummary[]
  documents: readonly SourceDocumentSummary[]
  brandId: string
  canEdit: boolean
}) {
  return (
    <Card className="divide-y">
      {claims.map((claim) => (
        <div key={claim.id} className="flex flex-col gap-2 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-foreground">{claim.text}</p>
              <p className="text-muted-foreground text-xs">
                {claim.sourceDocumentTitle}, page {claim.sourcePage}
              </p>
            </div>
            {canEdit ? <RetireApprovedClaimButton approvedClaimId={claim.id} /> : null}
          </div>
          <details className="text-sm">
            <summary className="text-muted-foreground cursor-pointer">Page {claim.sourcePage} text</summary>
            <p className="text-muted-foreground mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap">
              {claim.pageText || 'No text was extracted from this page.'}
            </p>
          </details>
          {canEdit ? (
            <details className="text-sm">
              <summary className="text-muted-foreground cursor-pointer">Edit</summary>
              <div className="mt-3">
                <ApprovedClaimForm
                  brandId={brandId}
                  documents={documents}
                  editing={{
                    approvedClaimId: claim.id,
                    text: claim.text,
                    sourceDocumentId: claim.sourceDocumentId,
                    sourcePage: claim.sourcePage,
                  }}
                />
              </div>
            </details>
          ) : null}
        </div>
      ))}
    </Card>
  )
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
