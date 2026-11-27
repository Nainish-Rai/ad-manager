import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

import { CHANNEL_LABELS, fieldLabel } from '../services/ads-fields'
import type { ApprovedAdVersion, BundleFile, ExportCheck, ExportFinding } from './types'

/**
 * The approval certificate: which Ad Version was approved, what the Check found (dismissed Findings
 * included), which Rule Pack versions it ran against, and the Reviewer's signature. One PDF per export.
 */

const PAGE = { width: 612, height: 792, margin: 56 } as const
const SIZE = { title: 18, heading: 12, body: 9.5 } as const
const LINE_GAP = 1.45
const MUTED = rgb(0.38, 0.38, 0.42)

export async function approvalCertificate(approved: ApprovedAdVersion): Promise<BundleFile> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Approval certificate – ${approved.version.title} (Ad Version ${approved.version.number})`)
  doc.setCreationDate(approved.generatedAt)
  doc.setProducer('Ad Manager')
  const writer = new Writer(doc, {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  })
  writeHeader(writer, approved)
  writeAdVersion(writer, approved)
  writeSignature(writer, approved)
  writeCheck(writer, approved.check)
  writeFindings(writer, approved.findings)
  return { name: 'approval-certificate.pdf', data: await doc.save() }
}

function writeHeader(writer: Writer, approved: ApprovedAdVersion): void {
  writer.text('Approval certificate', { size: SIZE.title, bold: true })
  writer.text(`${approved.organizationName} · ${approved.brandName}`, { muted: true })
  writer.text(`Export ${approved.exportId} · generated ${formatDate(approved.generatedAt)}`, { muted: true })
  if (approved.ad.needsReReview) {
    writer.gap()
    writer.text(
      'Needs re-review: a Rule Pack changed after this approval. The Reviewer has not yet re-reviewed this Ad Version against the current Rules.',
      { bold: true },
    )
  }
}

function writeAdVersion(writer: Writer, approved: ApprovedAdVersion): void {
  const { version, ad } = approved
  writer.heading('Ad Version')
  writer.pair('Ad Version', `${version.number} (${version.id})`)
  writer.pair('Channel', CHANNEL_LABELS[ad.channel])
  writer.pair('Author', version.authorName)
  writer.pair('Saved', formatDate(version.createdAt))
  writer.pair('Destination', version.destinationUrl ?? 'None')
  writer.pair('Creative', imageLine(approved))
  for (const [key, value] of Object.entries(version.fields)) writer.pair(fieldLabel(ad.channel, key), value)
}

function imageLine({ version }: ApprovedAdVersion): string {
  switch (version.image.status) {
    case 'none':
      return 'None'
    case 'attached':
      return `${version.image.fileName} (included in this export)`
    case 'missing':
      return `${version.image.fileName} (file missing from storage, not included)`
  }
}

function writeSignature(writer: Writer, { signature }: ApprovedAdVersion): void {
  writer.heading('Reviewer signature')
  writer.pair('Meaning', signature.meaning)
  writer.pair('Signed by', `${signature.reviewerName} <${signature.reviewerEmail}>`)
  writer.pair('Signed at', formatDate(signature.signedAt))
  writer.pair('Re-authenticated at', formatDate(signature.reauthenticatedAt))
  writer.pair('Review', signature.reviewId)
}

function writeCheck(writer: Writer, check: ExportCheck): void {
  writer.heading('Check')
  if (check.status === 'not_checked') {
    writer.text('No completed full Check is recorded for this Ad Version.')
    return
  }
  writer.pair('Check', check.checkId)
  writer.pair('Completed', formatDate(check.completedAt))
  writer.pair('Verdict', VERDICT_LABELS[check.overallVerdict])
  writer.pair('Regulatory layer', VERDICT_LABELS[check.verdicts.regulatory])
  writer.pair('Platform layer', VERDICT_LABELS[check.verdicts.platform])
  const packs = Object.entries(check.rulePackVersions)
  writer.pair(
    'Rule Pack versions',
    packs.length === 0 ? 'None recorded' : packs.map(([pack, v]) => `${pack.toUpperCase()} v${v}`).join(', '),
  )
  writer.pair(
    'Judge model',
    check.judge.status === 'called'
      ? `${check.judge.model} (prompt ${check.judge.promptHash})`
      : 'Not called for this Check',
  )
}

function writeFindings(writer: Writer, findings: readonly ExportFinding[]): void {
  writer.heading(`Findings (${findings.length})`)
  if (findings.length === 0) {
    writer.text('The Check produced no Findings.')
    return
  }
  for (const finding of findings) {
    writer.text(
      `${finding.displaySeverity} · ${finding.ruleId} · ${finding.layer} · ${FINDING_STATE_LABELS[finding.state]}`,
      { bold: true },
    )
    writer.text(finding.message)
    if (finding.spanText) writer.text(`Wording: "${finding.spanText}"`, { muted: true })
    writer.text(`Source: ${finding.citation}`, { muted: true })
    if (finding.justification.status === 'given') writer.text(`Justification: ${finding.justification.text}`)
    if (finding.dismissal.status === 'dismissed') {
      const { reviewerName, at, reason } = finding.dismissal
      writer.text(`Dismissed by ${reviewerName} on ${formatDate(at)}: ${reason}`)
    }
    writer.gap()
  }
}

const VERDICT_LABELS = {
  compliant_review_pending: 'Compliant',
  non_compliant: 'Non-compliant',
  blocked: 'Blocked',
  incomplete: 'Incomplete',
} as const

const FINDING_STATE_LABELS = {
  open: 'Open',
  justified: 'Justified',
  dismissed: 'Dismissed',
  resolved_by_rewrite: 'Resolved by Rewrite',
  superseded: 'Superseded',
} as const

function formatDate(date: Date): string {
  return `${date.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

// ---------------------------------------------------------------------------------------------------------
// Layout: a top-down text cursor that wraps lines and starts a new page when the current one is full.

type TextOptions = { size?: number; bold?: boolean; muted?: boolean; indent?: number }

class Writer {
  private page: PDFPage
  private y: number

  constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: { regular: PDFFont; bold: PDFFont },
  ) {
    this.page = doc.addPage([PAGE.width, PAGE.height])
    this.y = PAGE.height - PAGE.margin
  }

  heading(label: string): void {
    this.gap(SIZE.heading)
    this.text(label, { size: SIZE.heading, bold: true })
    this.gap(2)
  }

  pair(label: string, value: string): void {
    this.text(label, { bold: true, muted: true })
    this.text(value, { indent: 10 })
  }

  text(value: string, options: TextOptions = {}): void {
    const size = options.size ?? SIZE.body
    const font = options.bold ? this.fonts.bold : this.fonts.regular
    const indent = options.indent ?? 0
    const width = PAGE.width - 2 * PAGE.margin - indent
    for (const line of wrap(toWinAnsi(value), font, size, width)) {
      this.ensureRoom(size * LINE_GAP)
      this.y -= size * LINE_GAP
      this.page.drawText(line, {
        x: PAGE.margin + indent,
        y: this.y,
        size,
        font,
        color: options.muted ? MUTED : rgb(0, 0, 0),
      })
    }
  }

  gap(points = SIZE.body / 2): void {
    this.y -= points
  }

  private ensureRoom(height: number): void {
    if (this.y - height >= PAGE.margin) return
    this.page = this.doc.addPage([PAGE.width, PAGE.height])
    this.y = PAGE.height - PAGE.margin
  }
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  return text.split(/\r?\n/).flatMap((paragraph) => wrapParagraph(paragraph, font, size, width))
}

function wrapParagraph(paragraph: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of paragraph.split(' ')) {
    const candidate = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    line = breakLongWord(word, font, size, width, lines)
  }
  lines.push(line)
  return lines
}

/** A word wider than the line (a long URL or hash) is split across lines; returns the remainder. */
function breakLongWord(word: string, font: PDFFont, size: number, width: number, lines: string[]): string {
  let rest = word
  while (font.widthOfTextAtSize(rest, size) > width) {
    let cut = rest.length - 1
    while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--
    lines.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  return rest
}

/** The standard PDF fonts only encode WinAnsi: keep Latin-1 and its extras, replace anything else. */
const WIN_ANSI_EXTRAS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

function toWinAnsi(text: string): string {
  return Array.from(text.replaceAll('\t', ' '))
    .map((char) => {
      const code = char.codePointAt(0) ?? 0
      const latin1 = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)
      return latin1 || char === '\n' || WIN_ANSI_EXTRAS.has(char) ? char : '?'
    })
    .join('')
}
