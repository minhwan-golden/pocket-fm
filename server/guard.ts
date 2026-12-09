import dns from 'node:dns/promises'
import net from 'node:net'

/**
 * Addresses a radio proxy must never dial. Covers the ranges that showed up in
 * the SSRF pass (loopback, link-local metadata, unique-local, CGNAT) plus the
 * other non-routable sets an open proxy should not reach.
 */
const BLOCK = new net.BlockList()

function block4(cidr: string, prefix: number) {
  BLOCK.addSubnet(cidr, prefix, 'ipv4')
}

function block6(cidr: string, prefix: number) {
  BLOCK.addSubnet(cidr, prefix, 'ipv6')
}

block4('0.0.0.0', 8) // unspecified / "this network"
block4('10.0.0.0', 8) // private
block4('100.64.0.0', 10) // CGNAT, includes 100.100.100.200 metadata
block4('127.0.0.0', 8) // loopback
block4('169.254.0.0', 16) // link-local, includes 169.254.169.254 metadata
block4('172.16.0.0', 12) // private
block4('192.0.0.0', 24) // IETF protocol assignments
block4('192.0.2.0', 24) // TEST-NET-1
block4('192.168.0.0', 16) // private
block4('198.18.0.0', 15) // benchmarking
block4('198.51.100.0', 24) // TEST-NET-2
block4('203.0.113.0', 24) // TEST-NET-3
block4('224.0.0.0', 4) // multicast
block4('240.0.0.0', 4) // reserved (includes broadcast)

block6('::', 128) // unspecified
block6('::1', 128) // loopback
block6('fc00::', 7) // unique local
block6('fe80::', 10) // link-local
block6('fec0::', 10) // deprecated site-local
block6('ff00::', 8) // multicast
block6('100::', 64) // discard
block6('2001:db8::', 32) // documentation

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.localdomain', '.internal', '.intranet', '.lan', '.home.arpa']

export type LookupFn = (hostname: string) => Promise<string[]>

export async function defaultLookup(hostname: string): Promise<string[]> {
  const rows = await dns.lookup(hostname, { all: true, verbatim: true })
  return rows.map((row) => row.address)
}

export type AllowedTarget = { ok: true; url: URL; address: string }
export type RejectedTarget = { ok: false; status: 403 | 502 }
export type TargetVerdict = AllowedTarget | RejectedTarget

type CacheEntry =
  | { at: number; kind: 'ok'; addresses: string[] }
  | { at: number; kind: 'blocked' }

const CACHE_TTL_MS = 15_000
const addressCache = new Map<string, CacheEntry>()

export function clearAddressCache(): void {
  addressCache.clear()
}

export function bareHostname(hostname: string): string {
  let host = hostname.trim().toLowerCase().replace(/\.+$/, '')
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  const zone = host.indexOf('%')
  if (zone !== -1) host = host.slice(0, zone)
  return host
}

/** inet_aton forms the URL parser may not already have canonicalised. */
export function parseInetAton(host: string): string | null {
  if (!/^[0-9a-fx.]+$/i.test(host)) return null
  const parts = host.split('.')
  if (parts.length < 1 || parts.length > 4 || parts.some((part) => part.length === 0)) return null
  const nums: number[] = []
  for (const part of parts) {
    const value = parseIpComponent(part)
    if (value === null) return null
    nums.push(value)
  }
  let packed = 0
  if (nums.length === 1) {
    if (nums[0]! > 0xffffffff) return null
    packed = nums[0]!
  } else if (nums.length === 2) {
    if (nums[0]! > 0xff || nums[1]! > 0xffffff) return null
    packed = ((nums[0]! << 24) | nums[1]!) >>> 0
  } else if (nums.length === 3) {
    if (nums[0]! > 0xff || nums[1]! > 0xff || nums[2]! > 0xffff) return null
    packed = ((nums[0]! << 24) | (nums[1]! << 16) | nums[2]!) >>> 0
  } else if (nums[0]! > 0xff || nums[1]! > 0xff || nums[2]! > 0xff || nums[3]! > 0xff) {
    return null
  } else {
    packed = ((nums[0]! << 24) | (nums[1]! << 16) | (nums[2]! << 8) | nums[3]!) >>> 0
  }
  return `${(packed >>> 24) & 255}.${(packed >>> 16) & 255}.${(packed >>> 8) & 255}.${packed & 255}`
}

function parseIpComponent(part: string): number | null {
  if (/^0x[0-9a-f]+$/i.test(part)) {
    const value = Number.parseInt(part.slice(2), 16)
    return Number.isFinite(value) ? value : null
  }
  if (!/^[0-9]+$/.test(part)) return null
  if (part.length > 1 && part.startsWith('0')) {
    if (!/^[0-7]+$/.test(part)) return null
    return Number.parseInt(part, 8)
  }
  const value = Number(part)
  return Number.isSafeInteger(value) ? value : null
}

export function ipLiteral(hostname: string): string | null {
  const host = bareHostname(hostname)
  if (!host) return null
  if (net.isIP(host)) return host
  return parseInetAton(host)
}

function ipv6Bytes(address: string): Buffer | null {
  if (net.isIP(address) !== 6) return null
  let ip = address.toLowerCase()
  const zone = ip.indexOf('%')
  if (zone !== -1) ip = ip.slice(0, zone)
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip)
  if (tail) {
    const octets = tail[2]!.split('.').map((part) => Number(part))
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
    const hex = octets.map((n) => n.toString(16).padStart(2, '0')).join('')
    ip = `${tail[1]}${hex.slice(0, 4)}:${hex.slice(4)}`
  }
  const halves = ip.split('::')
  if (halves.length > 2) return null
  const side = (value: string | undefined) => (value ? value.split(':') : [])
  const head = side(halves[0])
  const rest = halves.length === 2 ? side(halves[1]) : []
  if (halves.length === 1 && head.length !== 8) return null
  const missing = 8 - head.length - rest.length
  if (missing < 0) return null
  const groups = halves.length === 2 ? [...head, ...Array.from({ length: missing }, () => '0'), ...rest] : head
  if (groups.length !== 8) return null
  const bytes = Buffer.alloc(16)
  for (let i = 0; i < 8; i += 1) {
    const group = groups[i] ?? ''
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null
    bytes.writeUInt16BE(Number.parseInt(group, 16), i * 2)
  }
  return bytes
}

function formatV4(bytes: Buffer, offset: number): string {
  return `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`
}

/** IPv4 carried inside mapped, compatible, 6to4, or NAT64 addresses. */
export function embeddedIpv4(address: string): string | null {
  const bytes = ipv6Bytes(address)
  if (!bytes) return null
  const zeros = (start: number, end: number) => bytes.subarray(start, end).every((b) => b === 0)
  if (zeros(0, 10) && bytes[10] === 0xff && bytes[11] === 0xff) return formatV4(bytes, 12)
  if (zeros(0, 12)) return formatV4(bytes, 12)
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return formatV4(bytes, 2)
  const nat64 = bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b
  if (nat64 && zeros(4, 12)) return formatV4(bytes, 12)
  if (nat64 && bytes[4] === 0x00 && bytes[5] === 0x01) return formatV4(bytes, 12)
  return null
}

export function isBlockedIp(address: string): boolean {
  const family = net.isIP(address)
  if (family === 4) return BLOCK.check(address, 'ipv4')
  if (family === 6) {
    if (BLOCK.check(address, 'ipv6')) return true
    const embedded = embeddedIpv4(address)
    return embedded !== null && BLOCK.check(embedded, 'ipv4')
  }
  return true
}

export function isBlockedHostname(hostname: string): boolean {
  const host = bareHostname(hostname)
  if (!host || host.includes('%')) return true
  if (host === 'localhost' || host === 'metadata.google.internal' || host === 'metadata.google') return true
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true
  // Single-label names follow resolver search paths and can land inside the network.
  if (!host.includes('.') && !ipLiteral(host)) return true
  return false
}

export function isBlockedHost(hostname: string): boolean {
  const host = bareHostname(hostname)
  if (!host) return true
  const literal = ipLiteral(host)
  if (literal) return isBlockedIp(literal)
  return isBlockedHostname(host)
}

function preferPublic(addresses: string[]): string | null {
  const usable = addresses.filter((address) => net.isIP(address) && !isBlockedIp(address))
  if (usable.length !== addresses.length || usable.length === 0) return null
  return usable.find((address) => net.isIP(address) === 4) ?? usable[0] ?? null
}

function remember(hostname: string, entry: CacheEntry) {
  if (addressCache.size > 500) {
    const oldest = addressCache.keys().next().value
    if (oldest) addressCache.delete(oldest)
  }
  addressCache.set(hostname, entry)
}

export async function assessTarget(raw: string, lookup: LookupFn = defaultLookup, now = Date.now()): Promise<TargetVerdict> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, status: 403 }
  }
  if (url.username || url.password) return { ok: false, status: 403 }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, status: 403 }
  const hostname = bareHostname(url.hostname)
  if (!hostname || isBlockedHostname(hostname)) return { ok: false, status: 403 }
  const literal = ipLiteral(hostname)
  if (literal) {
    if (isBlockedIp(literal)) return { ok: false, status: 403 }
    return { ok: true, url, address: literal }
  }

  const useCache = lookup === defaultLookup
  if (useCache) {
    const cached = addressCache.get(hostname)
    if (cached && now - cached.at < CACHE_TTL_MS) {
      if (cached.kind === 'blocked') return { ok: false, status: 403 }
      const address = preferPublic(cached.addresses)
      if (!address) return { ok: false, status: 403 }
      return { ok: true, url, address }
    }
  }

  let addresses: string[]
  try {
    addresses = await withTimeout(lookup(hostname), 4_000)
  } catch {
    return { ok: false, status: 502 }
  }
  if (!addresses.length) return { ok: false, status: 502 }
  const address = preferPublic(addresses)
  if (!address) {
    if (useCache) remember(hostname, { at: now, kind: 'blocked' })
    return { ok: false, status: 403 }
  }
  if (useCache) remember(hostname, { at: now, kind: 'ok', addresses })
  return { ok: true, url, address }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('dns timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error('dns failed'))
      },
    )
  })
}
