import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

export type AddressCheck = { status: 'public' } | { status: 'private' } | { status: 'dns_failed' }

/**
 * Destinations are user input fetched from our server, so loopback, private and link-local addresses are refused.
 * Checked on every hop; a DNS answer that changes between this lookup and the fetch is not covered (local MVP).
 * The only exception is an exact `host:port` listed in `DESTINATION_ALLOWED_PRIVATE_HOSTS`, which the verify
 * harness sets to its fixture server; unset, nothing is allowed.
 */
export async function checkAddress(url: URL): Promise<AddressCheck> {
  if (allowedPrivateHosts().has(url.host)) return { status: 'public' }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost')) return { status: 'private' }
  const addresses = isIP(host) ? [host] : await resolve(host)
  if (addresses.length === 0) return { status: 'dns_failed' }
  return addresses.some(isPrivateAddress) ? { status: 'private' } : { status: 'public' }
}

function allowedPrivateHosts(): Set<string> {
  const value = process.env.DESTINATION_ALLOWED_PRIVATE_HOSTS ?? ''
  return new Set(
    value
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  )
}

async function resolve(host: string): Promise<string[]> {
  try {
    const answers = await lookup(host, { all: true })
    return answers.map((answer) => answer.address)
  } catch {
    return []
  }
}

function isPrivateAddress(address: string): boolean {
  return isIP(address) === 4 ? isPrivateIpv4(address) : isPrivateIpv6(address.toLowerCase())
}

function isPrivateIpv4(address: string): boolean {
  const [a = 0, b = 0] = address.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  )
}

function isPrivateIpv6(address: string): boolean {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped?.[1]) return isPrivateIpv4(mapped[1])
  return (
    address === '::' ||
    address === '::1' ||
    address.startsWith('fc') ||
    address.startsWith('fd') ||
    /^fe[89ab]/.test(address)
  )
}
