import { z } from 'zod'

import { err, ok, type Result } from '../../domain/result'
import { feedUrl, getFeed, saveFeedValidators } from './http'
import { saveFeedItems, type FeedItem } from './store'
import type { FeedCounts, FeedOutcome, FeedReason } from './types'

/**
 * Federal Register API: documents from FDA, FTC and HHS published since yesterday, today's public-inspection
 * desk for the same agencies, and every document on a watched RIN or docket. Dedupe key: document number,
 * so a public-inspection document and its later published version are one Regulatory Update.
 */

const API = 'https://www.federalregister.gov/api/v1'
export const FEDERAL_REGISTER_AGENCIES = [
  'food-and-drug-administration',
  'federal-trade-commission',
  'health-and-human-services-department',
] as const
/** Adequate provision NPRM (#1): maps to a Policy Flag, so every document on it matters. */
export const WATCHED_RINS = ['0910-AJ14'] as const
/** Dockets watched for every Organization. Radar watches that look like a docket id are added per run. */
export const WATCHED_DOCKET_IDS: readonly string[] = []
const DOCKET_ID = /^[A-Z]{2,6}-\d{4}-[A-Z]-\d{3,5}$/
const PER_PAGE = 100
const MAX_PAGES = 3
const WATCH_PER_PAGE = 20

const agency = z.object({
  name: z.string().nullish(),
  raw_name: z.string().nullish(),
  slug: z.string().nullish(),
})

const documentsPage = z.object({
  next_page_url: z.string().nullish(),
  results: z
    .array(
      z.object({
        document_number: z.string().min(1),
        title: z.string().min(1),
        abstract: z.string().nullish(),
        html_url: z.url(),
        publication_date: z.iso.date(),
        type: z.string().nullish(),
        agencies: z.array(agency).default([]),
        regulation_id_numbers: z.array(z.string()).default([]),
        docket_ids: z.array(z.string()).default([]),
      }),
    )
    .default([]),
})

const publicInspection = z.object({
  results: z.array(
    z.object({
      document_number: z.string().min(1),
      title: z.string().min(1),
      html_url: z.url(),
      filed_at: z.string().nullish(),
      publication_date: z.iso.date().nullish(),
      type: z.string().nullish(),
      agencies: z.array(agency).default([]),
      docket_numbers: z.array(z.string()).default([]),
      subject_1: z.string().nullish(),
    }),
  ),
})

type DocumentsPage = z.infer<typeof documentsPage>
type FederalRegisterDocument = DocumentsPage['results'][number]

export async function ingestFederalRegisterDocuments(feed: string, since: Date): Promise<FeedOutcome> {
  const query = new URLSearchParams({
    'conditions[publication_date][gte]': since.toISOString().slice(0, 10),
    per_page: String(PER_PAGE),
    order: 'newest',
  })
  for (const slug of FEDERAL_REGISTER_AGENCIES) query.append('conditions[agencies][]', slug)
  return ingestDocumentPages(feed, `${API}/documents.json?${query}`, MAX_PAGES)
}

export async function ingestFederalRegisterPublicInspection(feed: string): Promise<FeedOutcome> {
  const url = feedUrl(feed, `${API}/public-inspection-documents/current.json`)
  const response = await getJson(url, publicInspection)
  if (!response.ok) return response
  if (response.value.status === 'not_modified') return ok(NOT_MODIFIED)
  const ours = response.value.data.results.filter((document) =>
    document.agencies.some((agency) => isWatchedAgency(agency.slug)),
  )
  const saved = await saveFeedItems(
    ours.map((document) => ({
      source: 'federal_register',
      sourceId: document.document_number,
      dedupeKey: dedupeKeyFor(document.document_number),
      title: `Public inspection: ${document.title.trim()}`,
      url: document.html_url,
      publishedAt: new Date(document.filed_at ?? document.publication_date ?? Date.now()),
      text: [
        document.type,
        agencyNames(document.agencies),
        document.subject_1,
        document.docket_numbers.length > 0 ? `Docket ${document.docket_numbers.join(', ')}` : '',
        document.publication_date ? `Scheduled for publication ${document.publication_date}.` : '',
      ]
        .filter(Boolean)
        .join('. '),
    })),
  )
  await saveFeedValidators(url, response.value.validators)
  return ok({ listed: ours.length, ...saved, failed: 0, notModified: false })
}

/** Every document on a watched RIN or docket, newest first, whatever its date. */
export async function ingestFederalRegisterWatches(
  feed: string,
  radarWatches: string[],
): Promise<FeedOutcome> {
  const dockets = [
    ...new Set([...WATCHED_DOCKET_IDS, ...radarWatches.filter((topic) => DOCKET_ID.test(topic))]),
  ]
  const watches = [
    ...WATCHED_RINS.map((rin) => ['conditions[regulation_id_number]', rin] as const),
    ...dockets.map((docket) => ['conditions[docket_id]', docket] as const),
  ]
  const totals: FeedCounts = { ...NOT_MODIFIED, notModified: false }
  for (const [condition, value] of watches) {
    const query = new URLSearchParams({
      [condition]: value,
      per_page: String(WATCH_PER_PAGE),
      order: 'newest',
    })
    const outcome = await ingestDocumentPages(feed, `${API}/documents.json?${query}`, 1)
    if (!outcome.ok) return outcome
    totals.listed += outcome.value.listed
    totals.added += outcome.value.added
    totals.duplicates += outcome.value.duplicates
  }
  return ok(totals)
}

const NOT_MODIFIED: FeedCounts = { listed: 0, added: 0, duplicates: 0, failed: 0, notModified: true }

async function ingestDocumentPages(feed: string, firstUrl: string, maxPages: number): Promise<FeedOutcome> {
  const totals: FeedCounts = { ...NOT_MODIFIED, notModified: false }
  let url: string | null | undefined = feedUrl(feed, firstUrl)
  for (let page = 0; url && page < maxPages; page++) {
    const response: Result<JsonResponse<DocumentsPage>, FeedReason> = await getJson(url, documentsPage)
    if (!response.ok) return response
    if (response.value.status === 'not_modified') break
    const saved = await saveFeedItems(response.value.data.results.map(toFeedItem))
    totals.listed += response.value.data.results.length
    totals.added += saved.added
    totals.duplicates += saved.duplicates
    url = response.value.data.next_page_url
  }
  return ok(totals)
}

type JsonResponse<T> =
  | { status: 'not_modified' }
  | { status: 'fetched'; data: T; validators: { etag: string | null; lastModified: string | null } }

async function getJson<T>(url: string, schema: z.ZodType<T>): Promise<Result<JsonResponse<T>, FeedReason>> {
  const response = await getFeed(url)
  if (!response.ok) return response
  if (response.value.status === 'not_modified') return ok({ status: 'not_modified' })
  const parsed = schema.safeParse(parseJson(response.value.body))
  if (!parsed.success) return err('source_format_changed')
  return ok({ status: 'fetched', data: parsed.data, validators: response.value.validators })
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

function toFeedItem(document: FederalRegisterDocument): FeedItem {
  return {
    source: 'federal_register',
    sourceId: document.document_number,
    dedupeKey: dedupeKeyFor(document.document_number),
    title: document.title.trim(),
    url: document.html_url,
    // Noon UTC keeps the calendar day the same in every US time zone.
    publishedAt: new Date(`${document.publication_date}T12:00:00Z`),
    text: [
      document.type,
      agencyNames(document.agencies),
      document.abstract,
      document.regulation_id_numbers.length > 0 ? `RIN ${document.regulation_id_numbers.join(', ')}` : '',
      document.docket_ids.length > 0 ? `Docket ${document.docket_ids.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('. '),
  }
}

function dedupeKeyFor(documentNumber: string): string {
  return `federal_register:${documentNumber}`
}

function isWatchedAgency(slug: string | null | undefined): boolean {
  return (FEDERAL_REGISTER_AGENCIES as readonly (string | null | undefined)[]).includes(slug)
}

function agencyNames(agencies: z.infer<typeof agency>[]): string {
  return agencies
    .map((entry) => entry.name ?? entry.raw_name ?? '')
    .filter(Boolean)
    .join(', ')
}
