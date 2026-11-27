/** Inbox times are rendered on the server in US Eastern time, like the Radar. */
const TIME_ZONE = 'America/New_York'

export function formatDateTime(date: Date): string {
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TIME_ZONE,
    timeZoneName: 'short',
  })
}

/** A digest period key: `2026-11-27` (a UTC day) or `2026-W48` (an ISO week). */
export function formatPeriod(key: string): string {
  if (key.includes('-W')) return `Week ${key.split('-W')[1]}, ${key.slice(0, 4)}`
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
