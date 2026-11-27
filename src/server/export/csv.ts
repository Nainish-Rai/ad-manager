import { GOOGLE_MAX_DESCRIPTIONS, GOOGLE_MAX_HEADLINES } from '../services/ads-fields'
import type { ApprovedAdVersion, BundleFile } from './types'

/**
 * Bulk-upload CSVs in each platform's own import format, so the file goes straight into Meta Ads Manager
 * (Import ads in bulk) or Google Ads Editor (Account > Import > From file). Every row is created paused:
 * the export never starts spend by itself.
 */

const CSV_NEWLINE = '\r\n'

const META_COLUMNS = [
  'Campaign Name',
  'Campaign Status',
  'Campaign Objective',
  'Buying Type',
  'Ad Set Name',
  'Ad Set Run Status',
  'Ad Name',
  'Ad Status',
  'Title',
  'Body',
  'Link Description',
  'Link',
  'Image File Name',
  'Call to Action',
] as const

const GOOGLE_COLUMNS = [
  'Campaign',
  'Ad group',
  'Ad type',
  'Status',
  ...numbered('Headline', GOOGLE_MAX_HEADLINES),
  ...numbered('Description', GOOGLE_MAX_DESCRIPTIONS),
  'Final URL',
  'Path 1',
  'Path 2',
] as const

export function bulkUploadCsv(approved: ApprovedAdVersion): BundleFile {
  switch (approved.ad.channel) {
    case 'meta':
      return csvFile('meta-bulk-upload.csv', META_COLUMNS, metaRow(approved))
    case 'google_search':
      return csvFile('google-ads-editor.csv', GOOGLE_COLUMNS, googleRow(approved))
  }
}

function metaRow(approved: ApprovedAdVersion): Record<(typeof META_COLUMNS)[number], string> {
  const { fields, image } = approved.version
  return {
    'Campaign Name': campaignName(approved),
    'Campaign Status': 'PAUSED',
    'Campaign Objective': 'Outcome Traffic',
    'Buying Type': 'AUCTION',
    'Ad Set Name': adSetName(approved),
    'Ad Set Run Status': 'PAUSED',
    'Ad Name': adName(approved),
    'Ad Status': 'PAUSED',
    Title: fields.headline ?? '',
    Body: fields.primaryText ?? '',
    'Link Description': fields.description ?? '',
    Link: approved.version.destinationUrl ?? '',
    'Image File Name': image.status === 'none' ? '' : image.fileName,
    'Call to Action': 'LEARN_MORE',
  }
}

function googleRow(approved: ApprovedAdVersion): Record<string, string> {
  const { fields } = approved.version
  const copy = Object.fromEntries([
    ...numbered('Headline', GOOGLE_MAX_HEADLINES).map((column, i) => [
      column,
      fields[`headline${i + 1}`] ?? '',
    ]),
    ...numbered('Description', GOOGLE_MAX_DESCRIPTIONS).map((column, i) => [
      column,
      fields[`description${i + 1}`] ?? '',
    ]),
  ])
  return {
    Campaign: campaignName(approved),
    'Ad group': adSetName(approved),
    'Ad type': 'Responsive search ad',
    Status: 'Paused',
    ...copy,
    'Final URL': approved.version.destinationUrl ?? '',
    'Path 1': '',
    'Path 2': '',
  }
}

/** Names the media buyer can rename after import; the Ad name carries the Ad Version for traceability. */
function campaignName(approved: ApprovedAdVersion): string {
  return `${approved.brandName} – Ad Manager export`
}

function adSetName(approved: ApprovedAdVersion): string {
  return `${approved.brandName} – ${approved.version.title}`
}

function adName(approved: ApprovedAdVersion): string {
  return `${approved.version.title} (Ad Version ${approved.version.number})`
}

function csvFile(name: string, columns: readonly string[], row: Record<string, string>): BundleFile {
  const lines = [columns.map(cell), columns.map((column) => cell(row[column] ?? ''))]
  const text = lines.map((line) => line.join(',')).join(CSV_NEWLINE) + CSV_NEWLINE
  return { name, data: new TextEncoder().encode(text) }
}

/** RFC 4180: quote a cell that holds a comma, quote or line break, doubling inner quotes. */
function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function numbered(label: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${label} ${i + 1}`)
}
