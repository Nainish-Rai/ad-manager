import type { CheckInput, ProductProfileFact } from '../../types'

type Facts = CheckInput['productProfile']['facts']

/** A profile checker's needs: the facts it cannot run without, given the facts known so far. */
export type FactRequirement = (facts: Facts) => readonly ProductProfileFact[]

export function unknownFacts(facts: Facts, wanted: readonly ProductProfileFact[]): ProductProfileFact[] {
  return wanted.filter((fact) => facts[fact] === undefined)
}
