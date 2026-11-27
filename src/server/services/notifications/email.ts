import type { DigestUpdate, WeeklyCounts } from './payloads'

/**
 * Digest emails. Local only (#1: no outbound services in the MVP): the rendered email is written to the
 * server console instead of being sent, and the inbox copy says so.
 */

export type DigestEmail = { subject: string; text: string }

export function renderDailyDigestEmail(day: string, updates: DigestUpdate[]): DigestEmail {
  const lines = updates.flatMap((update) => [
    `• ${update.title}`,
    `  ${update.url}`,
    ...update.ads.map((ad) => `  – ${ad.label} (matched “${ad.matched}”)`),
  ])
  const count = updates.length
  return {
    subject: `${count} Regulatory ${count === 1 ? 'Update matches' : 'Updates match'} your Ads (${day})`,
    text: lines.join('\n'),
  }
}

export function renderWeeklySummaryEmail(from: string, to: string, counts: WeeklyCounts): DigestEmail {
  return {
    subject: `Weekly summary ${from} – ${to}`,
    text: [
      `No Regulatory Update matched your Ads this week; ${counts.regulatoryUpdates} were stored.`,
      `Sent to review: ${counts.sentToReview}. Approved: ${counts.approved}. Changes requested: ${counts.changesRequested}.`,
      `Flagged for re-review: ${counts.flaggedForReReview}.`,
      `Now waiting for review: ${counts.waitingForReview}. Needs re-review: ${counts.needsReReview}.`,
    ].join('\n'),
  }
}

export function logEmail(to: string[], email: DigestEmail): void {
  console.info(`[email, not sent] to: ${to.join(', ')}\nsubject: ${email.subject}\n${email.text}`)
}
