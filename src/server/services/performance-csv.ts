import { z } from 'zod'

import type { Channel } from './ads-fields'

/**
 * Reading a Meta Ads Manager or Google Ads performance report (#22). Pure: text in, rows out. The platform
 * is recognized from the header row, and every data row is Zod-parsed into a named outcome, so a bad row
 * never stops the import.
 */

export const MAX_PERFORMANCE_CSV_BYTES = 5 * 1024 * 1024
export const MAX_PERFORMANCE_CSV_ROWS = 20_000
/** Platform exports can put a report title and date range above the header; it is looked for this far down. */
const HEADER_SEARCH_LINES = 10

export type RowMetrics = { impressions: number; clicks: number; spendCents: number; conversions: number }

/** What a row says about which Ad it is: our exported Ad name or Ad ID, and Google's ad group. */
export type RowKeys = { adName: string; adId: string; adGroup: string }

export type PerformanceRow = { line: number; label: string } & (
  | { status: 'valid'; keys: RowKeys; metrics: RowMetrics; period: Period }
  | { status: 'invalid'; problems: string[] }
  | { status: 'total' }
)

export type Period = { status: 'stated'; from: string; to: string } | { status: 'not_stated' }

export type ParsedPerformanceCsv =
  | { status: 'unrecognized' }
  | { status: 'too_many_rows' }
  | { status: 'parsed'; platform: Channel; rows: PerformanceRow[] }

export function parsePerformanceCsv(bytes: Uint8Array): ParsedPerformanceCsv {
  const text = decode(bytes)
  if (text === undefined) return { status: 'unrecognized' }
  const lines = splitRecords(text)
  const header = findHeader(lines)
  if (!header) return { status: 'unrecognized' }
  const dataLines = lines.slice(header.index + 1).filter((line) => line.cells.some((cell) => cell.trim()))
  if (dataLines.length > MAX_PERFORMANCE_CSV_ROWS) return { status: 'too_many_rows' }
  return {
    status: 'parsed',
    platform: header.format.platform,
    rows: dataLines.map((line) => parseRow(line, header.columns)),
  }
}

// ---------------------------------------------------------------------------------------------------------
// Formats

type Column =
  'adName' | 'adId' | 'adGroup' | 'impressions' | 'clicks' | 'spend' | 'conversions' | 'from' | 'to'

type Format = { platform: Channel; aliases: Record<Column, readonly string[]> }

/** Header names as each platform exports them, lowercased. A name also matches with a currency suffix. */
const FORMATS: readonly Format[] = [
  {
    platform: 'meta',
    aliases: {
      adName: ['ad name'],
      adId: ['ad id'],
      adGroup: [],
      impressions: ['impressions'],
      clicks: ['link clicks', 'clicks (all)', 'clicks'],
      spend: ['amount spent'],
      conversions: ['results', 'purchases', 'leads', 'conversions'],
      from: ['reporting starts'],
      to: ['reporting ends'],
    },
  },
  {
    platform: 'google_search',
    aliases: {
      adName: ['headline 1', 'ad name'],
      adId: ['ad id'],
      adGroup: ['ad group'],
      impressions: ['impr.', 'impressions'],
      clicks: ['clicks'],
      spend: ['cost'],
      conversions: ['conversions', 'conv.'],
      from: ['day', 'date'],
      to: ['day', 'date'],
    },
  },
]

type ColumnIndex = Partial<Record<Column, number>>

function findHeader(
  lines: readonly CsvLine[],
): { index: number; format: Format; columns: ColumnIndex } | undefined {
  for (const [index, line] of lines.slice(0, HEADER_SEARCH_LINES).entries()) {
    const names = line.cells.map((cell) => cell.trim().toLowerCase())
    for (const format of FORMATS) {
      const columns = resolveColumns(names, format)
      if (isUsable(columns)) return { index, format, columns }
    }
  }
  return undefined
}

function resolveColumns(names: readonly string[], format: Format): ColumnIndex {
  const entries = (Object.keys(format.aliases) as Column[]).map((column) => {
    const index = format.aliases[column]
      .map((alias) => names.findIndex((name) => name === alias || name.startsWith(`${alias} (`)))
      .find((found) => found >= 0)
    return [column, index] as const
  })
  return Object.fromEntries(entries.filter(([, index]) => index !== undefined))
}

/** A report is usable when it names the Ad and has impressions, clicks and spend. */
function isUsable(columns: ColumnIndex): boolean {
  const namesAd = columns.adName !== undefined || columns.adId !== undefined
  return namesAd && [columns.impressions, columns.clicks, columns.spend].every((index) => index !== undefined)
}

// ---------------------------------------------------------------------------------------------------------
// Rows

/** Strips currency signs, thousands separators and a trailing percent sign. */
const metricText = z
  .string()
  .trim()
  .transform((value) => value.replace(/[$€£,\s]/g, '').replace(/%$/, ''))
/** Platforms print "--" where a metric is zero or not available. */
const dashAsZero = metricText.transform((value) => (value === '--' ? '0' : value))

const wholeNumber = dashAsZero.pipe(z.string().regex(/^\d+$/, 'is not a whole number')).transform(Number)
const amount = dashAsZero.pipe(z.string().regex(/^\d+(\.\d+)?$/, 'is not an amount')).transform(Number)
const optionalAmount = dashAsZero
  .transform((value) => (value === '' ? '0' : value))
  .pipe(z.string().regex(/^\d+(\.\d+)?$/, 'is not an amount'))
  .transform(Number)
const isoDate = z
  .string()
  .trim()
  .transform((value) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined))

const rowSchema = z
  .object({
    adName: z.string().trim(),
    adId: z.string().trim(),
    adGroup: z.string().trim(),
    impressions: wholeNumber,
    clicks: wholeNumber,
    spend: amount,
    conversions: optionalAmount,
    from: isoDate,
    to: isoDate,
  })
  .refine((row) => row.adName || row.adId, { message: 'Has no Ad name or Ad ID', path: ['row'] })
  .refine((row) => row.clicks <= row.impressions, {
    message: 'Has more clicks than impressions',
    path: ['row'],
    // Compare only once both counts parsed; a bad count already has its own problem.
    when: (payload) =>
      payload.issues.every((issue) => issue.path?.[0] !== 'impressions' && issue.path?.[0] !== 'clicks'),
  })

const COLUMN_LABELS: Record<Column, string> = {
  adName: 'Ad name',
  adId: 'Ad ID',
  adGroup: 'Ad group',
  impressions: 'Impressions',
  clicks: 'Clicks',
  spend: 'Amount spent',
  conversions: 'Results',
  from: 'Reporting starts',
  to: 'Reporting ends',
}

function parseRow(line: CsvLine, columns: ColumnIndex): PerformanceRow {
  const cell = (column: Column) => {
    const index = columns[column]
    return index === undefined ? '' : (line.cells[index] ?? '')
  }
  const label = cell('adName').trim() || cell('adId').trim() || `Row ${line.number}`
  if (isTotalRow(line, [cell('adName'), cell('adId')])) return { line: line.number, label, status: 'total' }
  const parsed = rowSchema.safeParse(
    Object.fromEntries((Object.keys(COLUMN_LABELS) as Column[]).map((column) => [column, cell(column)])),
  )
  if (!parsed.success) {
    return {
      line: line.number,
      label,
      status: 'invalid',
      problems: parsed.error.issues.map((issue) => describeIssue(issue.path[0], issue.message)),
    }
  }
  const row = parsed.data
  return {
    line: line.number,
    label,
    status: 'valid',
    keys: { adName: row.adName, adId: row.adId, adGroup: row.adGroup },
    metrics: {
      impressions: row.impressions,
      clicks: row.clicks,
      spendCents: Math.round(row.spend * 100),
      conversions: row.conversions,
    },
    period: row.from && row.to ? { status: 'stated', from: row.from, to: row.to } : { status: 'not_stated' },
  }
}

function describeIssue(path: PropertyKey | undefined, message: string): string {
  return typeof path === 'string' && path in COLUMN_LABELS
    ? `${COLUMN_LABELS[path as Column]} ${message}`
    : message
}

/** Google closes a report with "Total: Account" rows; counting them would double every Ad. */
function isTotalRow(line: CsvLine, keys: readonly string[]): boolean {
  return [line.cells[0] ?? '', ...keys].some((value) => /^total\b/i.test(value.trim()))
}

// ---------------------------------------------------------------------------------------------------------
// CSV text

type CsvLine = { number: number; cells: string[] }

const BYTE_ORDER_MARK = 0xfeff

/**
 * UTF-8, the UTF-16 "CSV (Excel)" download Google offers, or a Windows-1252 file saved from Excel. Text with
 * NUL characters left is a binary file (an image, a spreadsheet), not a CSV.
 */
function decode(bytes: Uint8Array): string | undefined {
  const decoded = decodeText(bytes)
  const text = decoded.charCodeAt(0) === BYTE_ORDER_MARK ? decoded.slice(1) : decoded
  return text.includes('\u0000') ? undefined : text
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** RFC 4180 records: quoted cells may hold commas, doubled quotes and line breaks. Tab-separated works too. */
function splitRecords(text: string): CsvLine[] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/))
  const delimiter = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ','
  const records: CsvLine[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let recordStart = 1
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else {
        if (char === '\n') line++
        cell += char
      }
    } else if (char === '"') quoted = true
    else if (char === delimiter) {
      cells.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      cells.push(cell)
      records.push({ number: recordStart, cells })
      cells = []
      cell = ''
      line++
      recordStart = line
    } else cell += char
  }
  if (cell || cells.length > 0) records.push({ number: recordStart, cells: [...cells, cell] })
  return records
}
