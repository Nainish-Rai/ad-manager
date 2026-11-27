import { checkAddress } from './address-guard'
import {
  MAX_REDIRECTS,
  MAX_ROBOTS_BYTES,
  ROBOTS_TIMEOUT_MS,
  SCANNER_ROBOTS_TOKEN,
  SCANNER_USER_AGENT,
} from './limits'
import { redirectTarget } from './redirect'

/**
 * Whether the site's robots.txt disallows our scanner from `url`. Any failure to read robots.txt (missing,
 * slow, unparseable, redirected to a refused address) allows the scan, as crawlers conventionally do.
 * The caller has already passed `url` through the address guard; redirects are guarded here.
 */
export async function isDisallowedByRobots(url: URL): Promise<boolean> {
  const robots = await getRobotsTxt(url)
  if (robots === undefined) return false
  const rules = rulesForScanner(robots)
  return isDisallowed(rules, url.pathname + url.search)
}

async function getRobotsTxt(url: URL): Promise<string | undefined> {
  try {
    const response = await fetchRobotsTxt(new URL('/robots.txt', url.origin), AbortSignal.timeout(ROBOTS_TIMEOUT_MS))
    if (!response?.ok) return undefined
    const text = await response.text()
    return text.slice(0, MAX_ROBOTS_BYTES)
  } catch {
    return undefined
  }
}

/** Follows redirects by hand so no hop reaches an address the guard refuses. */
async function fetchRobotsTxt(start: URL, signal: AbortSignal): Promise<Response | undefined> {
  let current = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (hop > 0 && (await checkAddress(current)).status !== 'public') return undefined
    const response = await fetch(current, {
      redirect: 'manual',
      signal,
      headers: { 'user-agent': SCANNER_USER_AGENT },
    })
    const next = redirectTarget(response, current)
    if (!next) return response
    await response.body?.cancel()
    current = next
  }
  return undefined
}

type RobotsRule = { allow: boolean; pattern: string }
type RobotsGroup = { agents: string[]; rules: RobotsRule[] }

/** The rules of the group naming our token, else the `*` group (Robots Exclusion Protocol, RFC 9309). */
function rulesForScanner(robots: string): RobotsRule[] {
  const groups = parseGroups(robots)
  const ours = groups.filter((group) => group.agents.includes(SCANNER_ROBOTS_TOKEN))
  const chosen = ours.length > 0 ? ours : groups.filter((group) => group.agents.includes('*'))
  return chosen.flatMap((group) => group.rules)
}

function parseGroups(robots: string): RobotsGroup[] {
  const groups: RobotsGroup[] = []
  let current: RobotsGroup | undefined
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const key = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (key === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
    } else if ((key === 'allow' || key === 'disallow') && current && value !== '') {
      current.rules.push({ allow: key === 'allow', pattern: value })
    }
  }
  return groups
}

/** The longest matching pattern wins; on a tie, Allow wins. */
function isDisallowed(rules: readonly RobotsRule[], path: string): boolean {
  let best: RobotsRule | undefined
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue
    const longer = !best || rule.pattern.length > best.pattern.length
    const tieAllow = best && rule.pattern.length === best.pattern.length && rule.allow
    if (longer || tieAllow) best = rule
  }
  return best !== undefined && !best.allow
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$')
  const body = anchored ? pattern.slice(0, -1) : pattern
  const source = body
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path)
}
