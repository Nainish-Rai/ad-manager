import Link from 'next/link'

import type { BrandDetail, ProductProfileFact } from '@/server/services/brands'
import { Card } from '@/ui/card'
import { Field } from '@/ui/field'

import { AsyncView, type AsyncState } from '../shared/async-view'
import { Notice } from '../shared/notice'
import { Screen } from '../shared/screen'
import { ActionForm } from './action-form'
import { confirmProductProfileAction, renameBrandAction, updateProductProfileAction } from './actions'
import { factLabels, listFacts, profileCheckLabels } from './copy'
import { SelectField, TextAreaField } from './profile-fields'
import { ProfileStatusBadge } from './settings-screen'

type BrandScreenProps = { title: string; state: AsyncState<BrandDetail> }

/** One Brand's Product Profile: the facts Rules depend on, and which checks are skipped until they are known. */
export function BrandScreen({ title, state }: BrandScreenProps) {
  return (
    <Screen title={title} description="The facts about this Brand that Rules depend on.">
      <Link href="/settings" className="text-muted-foreground text-sm underline underline-offset-4">
        Back to Brands
      </Link>
      <AsyncView
        state={state}
        empty={{ title: 'No Product Profile', detail: 'This Brand has no Product Profile yet.' }}
        retry={
          <Link href="/settings" className="text-foreground text-sm underline underline-offset-4">
            Go to Brands
          </Link>
        }
      >
        {(brand) => <BrandProfile brand={brand} />}
      </AsyncView>
    </Screen>
  )
}

function BrandProfile({ brand }: { brand: BrandDetail }) {
  return (
    <div className="flex flex-col gap-6">
      {brand.canEdit ? null : (
        <Notice tone="info">
          Only an Admin can edit a Brand and its Product Profile. You can read it here.
        </Notice>
      )}
      <SkippedChecks brand={brand} />
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-foreground text-base font-medium">Product Profile</h2>
          <ProfileStatusBadge status={brand.profile.status} />
        </div>
        {brand.canEdit ? (
          <ProfileForm key={brand.profile.version} brand={brand} />
        ) : (
          <ProfileFacts brand={brand} />
        )}
      </Card>
      {brand.canEdit ? <Confirmation brand={brand} /> : null}
      {brand.canEdit ? <RenameBrand key={brand.name} brand={brand} /> : null}
    </div>
  )
}

function SkippedChecks({ brand }: { brand: BrandDetail }) {
  const { skippedChecks } = brand.profile
  if (skippedChecks.length === 0) {
    return <Notice tone="info">Every profile-dependent check runs for this Brand&rsquo;s Ads.</Notice>
  }
  return (
    <Card className="flex flex-col gap-2 p-5" data-testid="skipped-checks">
      <h2 className="text-foreground text-base font-medium">Checks skipped until the Profile is filled in</h2>
      <ul className="flex flex-col gap-1.5">
        {skippedChecks.map((check) => (
          <li key={check.checkerId} className="text-sm">
            <span className="text-foreground">{profileCheckLabels[check.checkerId]}</span>
            <span className="text-muted-foreground"> &middot; needs {listFacts(check.missing)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function yesNoValue(value: boolean | undefined): string {
  if (value === undefined) return ''
  return value ? 'yes' : 'no'
}

function ProfileForm({ brand }: { brand: BrandDetail }) {
  const { facts, missing } = brand.profile
  const hintFor = (fact: ProductProfileFact) => (missing.includes(fact) ? 'Not known yet' : undefined)
  return (
    <ActionForm
      action={updateProductProfileAction}
      submitLabel="Save Product Profile"
      savedLabel="Product Profile saved."
    >
      <input type="hidden" name="brandId" value={brand.id} />
      <input type="hidden" name="expectedVersion" value={brand.profile.version} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="prescription"
          name="prescription"
          label={factLabels.prescription}
          defaultValue={yesNoValue(facts.prescription)}
          hint={hintFor('prescription')}
        >
          <option value="">Unknown</option>
          <option value="yes">Yes, prescription only</option>
          <option value="no">No</option>
        </SelectField>
        <SelectField
          id="compounded"
          name="compounded"
          label={factLabels.compounded}
          defaultValue={yesNoValue(facts.compounded)}
          hint={hintFor('compounded')}
        >
          <option value="">Unknown</option>
          <option value="yes">Yes, compounded</option>
          <option value="no">No</option>
        </SelectField>
        <Field
          id="compoundingPharmacy"
          name="compoundingPharmacy"
          label={factLabels.compoundingPharmacy}
          defaultValue={facts.compoundingPharmacy ?? ''}
        />
        <Field
          id="activeIngredient"
          name="activeIngredient"
          label={factLabels.activeIngredient}
          defaultValue={facts.activeIngredient ?? ''}
        />
        <Field
          id="relatedBrandNameDrug"
          name="relatedBrandNameDrug"
          label={factLabels.relatedBrandNameDrug}
          defaultValue={facts.relatedBrandNameDrug ?? ''}
        />
        <SelectField
          id="certificationStatus"
          name="certificationStatus"
          label={factLabels.certificationStatus}
          defaultValue={facts.certificationStatus ?? ''}
          hint={hintFor('certificationStatus')}
        >
          <option value="">Unknown</option>
          <option value="none">None on file</option>
          <option value="pending">Applied, pending</option>
          <option value="certified">Certified</option>
        </SelectField>
      </div>
      <TextAreaField
        id="requiredDisclosures"
        name="requiredDisclosures"
        label={factLabels.requiredDisclosures}
        hint="One disclosure per line."
        defaultValue={facts.requiredDisclosures?.join('\n') ?? ''}
      />
      <TextAreaField
        id="safetyInformation"
        name="safetyInformation"
        label={factLabels.safetyInformation}
        rows={4}
        defaultValue={facts.safetyInformation ?? ''}
      />
    </ActionForm>
  )
}

function ProfileFacts({ brand }: { brand: BrandDetail }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {(Object.keys(factLabels) as ProductProfileFact[]).map((fact) => (
        <div key={fact} className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-sm">{factLabels[fact]}</dt>
          <dd className="text-foreground text-sm whitespace-pre-line">{factText(brand, fact)}</dd>
        </div>
      ))}
    </dl>
  )
}

const CERTIFICATION_TEXT = {
  none: 'None on file',
  pending: 'Applied, pending',
  certified: 'Certified',
} as const

function factText(brand: BrandDetail, fact: ProductProfileFact): string {
  const { facts } = brand.profile
  switch (fact) {
    case 'prescription':
    case 'compounded':
      return facts[fact] === undefined ? 'Unknown' : facts[fact] ? 'Yes' : 'No'
    case 'certificationStatus':
      return facts.certificationStatus ? CERTIFICATION_TEXT[facts.certificationStatus] : 'Unknown'
    case 'requiredDisclosures':
      return facts.requiredDisclosures?.join('\n') ?? 'Unknown'
    case 'compoundingPharmacy':
    case 'activeIngredient':
    case 'relatedBrandNameDrug':
    case 'safetyInformation':
      return facts[fact] ?? 'Unknown'
  }
}

function Confirmation({ brand }: { brand: BrandDetail }) {
  const { confirmation, missing, version } = brand.profile
  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="text-foreground text-base font-medium">Confirm the Product Profile</h2>
      <p className="text-muted-foreground text-sm">
        {confirmation.status === 'confirmed'
          ? `Confirmed ${confirmation.at.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}.`
          : 'Confirm once every fact is right. Confirming re-checks this Brand’s Ads.'}
        {missing.length > 0 ? ` Still missing: ${listFacts(missing)}.` : ''}
      </p>
      <ActionForm
        action={confirmProductProfileAction}
        submitLabel="Confirm Product Profile"
        savedLabel="Product Profile confirmed."
      >
        <input type="hidden" name="brandId" value={brand.id} />
        <input type="hidden" name="expectedVersion" value={version} />
      </ActionForm>
    </Card>
  )
}

function RenameBrand({ brand }: { brand: BrandDetail }) {
  return (
    <Card className="p-5">
      <ActionForm action={renameBrandAction} submitLabel="Rename" savedLabel="Brand renamed." inline>
        <input type="hidden" name="brandId" value={brand.id} />
        <Field
          id="brand-rename"
          name="name"
          label="Brand name"
          defaultValue={brand.name}
          maxLength={80}
          required
        />
      </ActionForm>
    </Card>
  )
}
