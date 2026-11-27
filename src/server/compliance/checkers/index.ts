import type { Checker } from '../types'
import { createDestinationPageTextChecker, destinationPixelChecker } from './destination'

/**
 * Every registered checker, in run order: deterministic checkers first, the LLM judge last.
 * Append-only: add one import and one line per checker.
 */
export const checkers: readonly Checker[] = [
  // one checker per line
  destinationPixelChecker,
  createDestinationPageTextChecker(() => checkers),
]
