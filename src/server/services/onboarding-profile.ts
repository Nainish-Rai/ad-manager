import { z } from 'zod'

import { generateStructured, type AiReason } from '../ai'
import type { ProductProfileFact, ProductProfileFacts } from '../compliance'
import { err, ok, type Result } from '../domain/result'

/**
 * The AI pre-fill of a Product Profile from the text onboarding already checked (#14). Nothing is saved
 * here: the person confirms the facts through the Brands service (#6).
 */

/** A fact the model is less sure of than this is marked for the person to check. */
export const PREFILL_CONFIDENCE_THRESHOLD = 0.7
/** The page text sent to the model, capped to keep the prompt small. */
const MAX_PREFILL_TEXT_CHARS = 12_000

/** A suggested value for one fact, or none, and whether the person should look at it closely. */
export type PrefilledFact<T> = { value: T | undefined; uncertain: boolean }

export type ProfilePrefill = {
  facts: { [F in ProductProfileFact]: PrefilledFact<ProductProfileFacts[F]> }
  /** Products and ingredients worth watching on the Radar, as the page names them. */
  watchTopics: readonly string[]
}

const confidence = z.number().min(0).max(1)
const yesNo = z.object({ value: z.enum(['yes', 'no', 'unknown']), confidence })
const textFact = z.object({ value: z.string(), confidence })

/** MiniMax rejects nullable fields in output schemas, so "unknown" is a value and blank text means none. */
const prefillSchema = z.object({
  prescription: yesNo,
  compounded: yesNo,
  compoundingPharmacy: textFact,
  activeIngredient: textFact,
  relatedBrandNameDrug: textFact,
  certificationStatus: z.object({ value: z.enum(['none', 'pending', 'certified', 'unknown']), confidence }),
  requiredDisclosures: z.object({ value: z.array(z.string()), confidence }),
  safetyInformation: textFact,
  watchTopics: z.array(z.string()),
})
type PrefillOutput = z.infer<typeof prefillSchema>

const SYSTEM = `You read a US healthcare company's homepage or ad text and suggest the facts of its main product's
Product Profile for compliance checking. Use only what the text says or clearly implies; never guess.
For each fact give a value and your confidence from 0 to 1. Use "unknown" or an empty string when the text does
not say. certificationStatus is LegitScript or Google healthcare certification: "certified" only when the text
says so. requiredDisclosures are disclosures the text shows as required (for example "not FDA-approved").
safetyInformation is the Important Safety Information text if shown, shortened to at most 600 characters.
watchTopics lists up to 5 product names, ingredients or brand-name drugs worth watching for regulatory news.`

export async function prefillProfileFrom(text: string): Promise<Result<ProfilePrefill, AiReason>> {
  const output = await generateStructured('extraction', prefillSchema, {
    system: SYSTEM,
    prompt: text.slice(0, MAX_PREFILL_TEXT_CHARS),
  })
  if (!output.ok) return err(output.reason)
  return ok(toPrefill(output.value))
}

function toPrefill(output: PrefillOutput): ProfilePrefill {
  return {
    facts: {
      prescription: fact(yesNoValue(output.prescription.value), output.prescription.confidence),
      compounded: fact(yesNoValue(output.compounded.value), output.compounded.confidence),
      compoundingPharmacy: textValue(output.compoundingPharmacy),
      activeIngredient: textValue(output.activeIngredient),
      relatedBrandNameDrug: textValue(output.relatedBrandNameDrug),
      certificationStatus: fact(
        output.certificationStatus.value === 'unknown' ? undefined : output.certificationStatus.value,
        output.certificationStatus.confidence,
      ),
      requiredDisclosures: fact(
        nonEmpty(output.requiredDisclosures.value.map((line) => line.trim()).filter(Boolean)),
        output.requiredDisclosures.confidence,
      ),
      safetyInformation: textValue(output.safetyInformation),
    },
    watchTopics: [...new Set(output.watchTopics.map((topic) => topic.trim()).filter(Boolean))].slice(0, 5),
  }
}

/** An empty pre-fill: every fact unknown, for filling by hand when the model is unavailable. */
export function emptyPrefill(): ProfilePrefill {
  const unknown = { value: undefined, uncertain: true }
  return {
    facts: {
      prescription: unknown,
      compounded: unknown,
      compoundingPharmacy: unknown,
      activeIngredient: unknown,
      relatedBrandNameDrug: unknown,
      certificationStatus: unknown,
      requiredDisclosures: unknown,
      safetyInformation: unknown,
    },
    watchTopics: [],
  }
}

function fact<T>(value: T | undefined, confidence: number): PrefilledFact<T> {
  return { value, uncertain: value === undefined || confidence < PREFILL_CONFIDENCE_THRESHOLD }
}

/** Models sometimes write "unknown" instead of leaving the text blank. */
const NO_VALUE = /^(unknown|n\/?a|none|not (stated|specified|mentioned|available)|unspecified)\.?$/i

function textValue(output: { value: string; confidence: number }): PrefilledFact<string> {
  const value = output.value.trim()
  return fact(value && !NO_VALUE.test(value) ? value : undefined, output.confidence)
}

function yesNoValue(value: 'yes' | 'no' | 'unknown'): boolean | undefined {
  switch (value) {
    case 'yes':
      return true
    case 'no':
      return false
    case 'unknown':
      return undefined
  }
}

function nonEmpty<T>(list: T[]): T[] | undefined {
  return list.length > 0 ? list : undefined
}
