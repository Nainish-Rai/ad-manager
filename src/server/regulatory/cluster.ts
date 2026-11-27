import { and, eq, gte, isNull } from 'drizzle-orm'

import { db } from '../db/client'
import { regulatoryUpdates } from '../db/schema'
import { contentWords } from './wording'

/**
 * Clusters one story told by several sources (an FDA press release, its warning letter, a Federal Register
 * notice): updates from different sources within a few days that name the same company or product, or
 * carry nearly the same title. The first-seen update stays the primary; the others point at it.
 */

const CLUSTER_WINDOW_DAYS = 7
/** Only recent updates are compared; older ones were clustered on the runs that ingested them. */
const LOOKBACK_DAYS = 30
const DAY_MS = 86_400_000
const MIN_SUBJECT_CHARS = 4
const MIN_TITLE_WORDS = 4
const TITLE_SIMILARITY = 0.7
const COMPANY_SUFFIXES = /\b(inc|llc|ltd|corp|corporation|co|company|pharmacy|pharmaceuticals?|labs?)\b/g
const AGENCY_SUBJECTS = new Set([
  'fda',
  'ftc',
  'hhs',
  'food and drug administration',
  'federal trade commission',
])

type Candidate = {
  id: string
  source: string
  title: string
  publishedAt: Date
  createdAt: Date
  subjects: string[] | null
}

/** Returns how many updates joined a cluster on this run. */
export async function clusterRecentUpdates(now: Date): Promise<number> {
  const candidates = await db
    .select({
      id: regulatoryUpdates.id,
      source: regulatoryUpdates.source,
      title: regulatoryUpdates.title,
      publishedAt: regulatoryUpdates.publishedAt,
      createdAt: regulatoryUpdates.createdAt,
      subjects: regulatoryUpdates.subjects,
    })
    .from(regulatoryUpdates)
    .where(
      and(
        isNull(regulatoryUpdates.clusterOfId),
        gte(regulatoryUpdates.publishedAt, new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS)),
      ),
    )
  const joins = findClusterJoins(candidates)
  for (const [memberId, primaryId] of joins) {
    await db
      .update(regulatoryUpdates)
      .set({ clusterOfId: primaryId })
      .where(and(eq(regulatoryUpdates.id, memberId), isNull(regulatoryUpdates.clusterOfId)))
  }
  return joins.size
}

/** Member id → primary id. Earliest-seen first, so a primary never becomes a member of a later update. */
function findClusterJoins(candidates: Candidate[]): Map<string, string> {
  const ordered = [...candidates].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  )
  const joins = new Map<string, string>()
  const primaries: Candidate[] = []
  for (const candidate of ordered) {
    const primary = primaries.find((existing) => isSameStory(existing, candidate))
    if (primary) joins.set(candidate.id, primary.id)
    else primaries.push(candidate)
  }
  return joins
}

function isSameStory(a: Candidate, b: Candidate): boolean {
  if (a.source === b.source) return false
  if (Math.abs(a.publishedAt.getTime() - b.publishedAt.getTime()) > CLUSTER_WINDOW_DAYS * DAY_MS) return false
  return sharesSubject(a, b) || titleSimilarity(a.title, b.title) >= TITLE_SIMILARITY
}

function sharesSubject(a: Candidate, b: Candidate): boolean {
  const theirs = new Set(subjectKeys(b))
  return subjectKeys(a).some((key) => theirs.has(key))
}

function subjectKeys(candidate: Candidate): string[] {
  return (candidate.subjects ?? [])
    .map((subject) =>
      subject
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, ' ')
        .replace(COMPANY_SUFFIXES, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((key) => key.length >= MIN_SUBJECT_CHARS && !AGENCY_SUBJECTS.has(key))
}

/** Jaccard overlap of the titles' content words; short titles never cluster on wording alone. */
function titleSimilarity(a: string, b: string): number {
  const left = new Set(contentWords(a))
  const right = new Set(contentWords(b))
  if (left.size < MIN_TITLE_WORDS || right.size < MIN_TITLE_WORDS) return 0
  const shared = [...left].filter((word) => right.has(word)).length
  return shared / new Set([...left, ...right]).size
}
