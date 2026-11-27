import Link from 'next/link'

import type { BrandSummary } from '@/server/services/brands'
import type { DataExportSummary } from '@/server/services/data-export'
import { Badge } from '@/ui/badge'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Screen } from '../shared/screen'
import { ActionForm } from './action-form'
import { createBrandAction } from './actions'
import { listFacts } from './copy'
import { DataExportSection } from './data-export-section'

type SettingsScreenProps = {
  state: AsyncState<BrandSummary[]>
  canEdit: boolean
  dataExport: AsyncState<DataExportSummary>
}

export function SettingsScreen({ state, canEdit, dataExport }: SettingsScreenProps) {
  return (
    <Screen title="Settings" description="Your Organization, members and roles, Brands and Product Profiles.">
      <section className="flex flex-col gap-3" aria-labelledby="brands-heading">
        <h2 id="brands-heading" className="text-foreground text-base font-medium">
          Brands
        </h2>
        <AsyncView
          state={state}
          empty={{
            title: 'No Brands yet',
            detail: canEdit
              ? 'Create a Brand and fill in its Product Profile so Rules apply correctly.'
              : 'An Admin creates Brands and fills in their Product Profiles. Ask an Admin to add one.',
            action: canEdit ? <CreateBrandForm /> : undefined,
          }}
        >
          {(brands) => (
            <div className="flex flex-col gap-4">
              <BrandList brands={brands} />
              {canEdit ? (
                <Card className="p-4">
                  <CreateBrandForm />
                </Card>
              ) : null}
            </div>
          )}
        </AsyncView>
      </section>
      <DataExportSection state={dataExport} />
    </Screen>
  )
}

function CreateBrandForm() {
  return (
    <ActionForm action={createBrandAction} submitLabel="Create Brand" inline>
      <Field id="brand-name" name="name" label="New Brand name" maxLength={80} required />
    </ActionForm>
  )
}

function BrandList({ brands }: { brands: readonly BrandSummary[] }) {
  return (
    <Card className="divide-border divide-y">
      {brands.map((brand) => (
        <Link
          key={brand.id}
          href={`/settings/brands/${brand.id}`}
          className="hover:bg-muted/50 flex items-center justify-between gap-4 px-4 py-3"
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-foreground font-medium">{brand.name}</span>
            <span className="text-muted-foreground text-sm">
              {brand.missing.length > 0 ? `Missing: ${listFacts(brand.missing)}` : 'Every fact filled in'}
            </span>
          </span>
          <ProfileStatusBadge status={brand.profileStatus} />
        </Link>
      ))}
    </Card>
  )
}

export function ProfileStatusBadge({ status }: { status: BrandSummary['profileStatus'] }) {
  switch (status) {
    case 'complete':
      return <Badge variant="success">Profile complete</Badge>
    case 'incomplete':
      return <Badge variant="warning">Profile incomplete</Badge>
  }
}
