import type { Checker } from '../types'
import { claimsChecker } from './claims'
import { createDestinationPageTextChecker, destinationPixelChecker } from './destination'
import { judgeChecker } from './judge'
import { lexiconChecker } from './lexicon'
import { beforeAfterChecker, imageTextChecker } from './image'
import { compoundedSamenessChecker } from './profile'
import { compoundedDisclosureChecker } from './profile'
import { prescriptionCertificationChecker } from './profile'

/**
 * Every registered checker, in run order: deterministic checkers first, the LLM judge last.
 * Append-only: add one import and one line per checker.
 */
export const checkers: readonly Checker[] = [
  // one checker per line
  destinationPixelChecker,
  createDestinationPageTextChecker(() => checkers),
  imageTextChecker,
  beforeAfterChecker,
  lexiconChecker,
  compoundedSamenessChecker,
  compoundedDisclosureChecker,
  prescriptionCertificationChecker,
  claimsChecker,
  judgeChecker,
]
