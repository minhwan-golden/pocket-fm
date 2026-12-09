import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { LookupFunction } from 'node:net'
import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import zlib from 'node:zlib'
import type { Request, Response } from 'express'
import { isHlsUrl } from '../shared/media.ts'
import { assessTarget, bareHostname, isBlockedHost, type LookupFn } from './guard.ts'
import { PROXY_CONTENT_SECURITY_POLICY } from './headers.ts'

const SECRET = process.env.STREAM_SECRET || crypto.randomBytes(32).toString('hex')
const SIGN_TTL_MS = 6 * 60 * 60 * 1000
const UA =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 PocketFM/1.0'
const MAX_REDIRECTS = 3
const HEADER_TIMEOUT_MS = 12_000
const PLAYLIST_TIMEOUT_MS = 8_000
const STREAM_IDLE_MS = 45_000
const MAX_PLAYLIST_BYTES = 1_048_576

const PLAYLIST_TYPES = new Set([
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'application/mpegurl',
  'audio/mpegurl',
  'audio/x-mpegurl',
])

export function signPath(target: string, now = Date.now()): string {
  const exp = now + SIGN_TTL_MS
  const sig = crypto.createHmac('sha256', SECRET).update(`${exp}\n${target}`).digest('base64url')
  return `/api/media?exp=${exp}&sig=${sig}&u=${encodeURIComponent(target)}`
}

export function verifyPath(expRaw: unknown, sigRaw: unknown, targetRaw: unknown, now = Date.now()): string | null {
  const exp = Number(expRaw)
  const sig = typeof sigRaw === 'string' ? sigRaw : ''
  const target = typeof targetRaw === 'string' ? targetRaw : ''
  if (!Number.isFinite(exp) || exp < now || !sig || !target) return null
  if (!/^https?:\/\//i.test(target)) return null
  const expected = crypto.createHmac('sha256', SECRET).update(`${exp}\n${target}`).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  if (isBlockedUrl(target)) return null
  return target
}

export function isBlockedUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return true
  }
  if (url.username || url.password) return true
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true
  return isBlockedHost(url.hostname)
}

export { isBlockedHost }

export function classifyContentType(header: string): 'playlist' | 'media' | null {
  const base = header.split(',')[0]?.split(';')[0]?.trim().toLowerCase() ?? ''
  if (!base || !base.includes('/')) return null
  if (PLAYLIST_TYPES.has(base)) return 'playlist'
  if (base.startsWith('audio/')) return 'media'
  // MPEG-TS segments (CBS and other Wowza mounts) and fMP4 HLS (some EBS renditions).
  if (base === 'video/mp2t' || base === 'video/mpeg' || base === 'video/mp4' || base === 'application/mp4') return 'media'
  return null
}

export function rewritePlaylist(body: string, base: string, sign: (url: string) => string): string {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_all, uri: string) => {
          const signed = signable(uri, base, sign)
          return signed ? `URI="${signed}"` : 'URI=""'
        })
      }
      return signable(trimmed, base, sign) ?? ''
    })
    .join('\n')
}

function signable(value: string, base: string, sign: (url: string) => string): string | null {
  try {
    const abs = new URL(value, base).href
    if (!/^https?:\/\//i.test(abs) || isBlockedUrl(abs)) return null
    return sign(abs)
  } catch {
    return null
  }
}

function queryValue(value: unknown): string {
  return typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : ''
}

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function safeRange(value: string): string | undefined {
  if (!value || value.length > 128 || !/^bytes=\d*-\d*$/.test(value)) return undefined
  return value
}

function plain(res: Response, status: number, message: string) {
  if (res.headersSent || res.writableEnded) return
  res.status(status)
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-security-policy', PROXY_CONTENT_SECURITY_POLICY)
  res.end(message)
}

function pinnedLookup(address: string): LookupFunction {
  const family = net.isIP(address) === 6 ? 6 : 4
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, [{ address, family }])
    else callback(null, address, family)
  }
  return lookup
}

type Upstream = { status: number; headers: http.IncomingHttpHeaders; stream: http.IncomingMessage; finalUrl: string }

export async function openUpstream(
  raw: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  lookup?: LookupFn,
): Promise<{ ok: true; upstream: Upstream } | { ok: false; status: 403 | 502 }> {
  let current = raw
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (signal.aborted) return { ok: false, status: 502 }
    const verdict = await assessTarget(current, lookup)
    if (!verdict.ok) return { ok: false, status: verdict.status }
    let incoming: http.IncomingMessage
    try {
      incoming = await pinnedRequest(verdict.url, verdict.address, headers, signal)
    } catch {
      return { ok: false, status: 502 }
    }
    const status = incoming.statusCode || 0
    if (status >= 300 && status < 400 && status !== 304) {
      const loc = redirectLocation(incoming.headers.location)
      incoming.resume()
      if (!loc || hop === MAX_REDIRECTS) return { ok: false, status: 502 }
      try {
        current = new URL(loc, current).href
      } catch {
        return { ok: false, status: 502 }
      }
      continue
    }
    return { ok: true, upstream: { status, headers: incoming.headers, stream: incoming, finalUrl: current } }
  }
  return { ok: false, status: 502 }
}

function redirectLocation(value: string | string[] | undefined): string | null {
  const raw = headerValue(value).trim()
  if (!raw || /[\r\n\0]/.test(raw)) return null
  return raw
}

function pinnedRequest(url: URL, address: string, headers: Record<string, string>, signal: AbortSignal): Promise<http.IncomingMessage> {
  const secure = url.protocol === 'https:'
  const hostname = bareHostname(url.hostname)
  const port = url.port ? Number(url.port) : secure ? 443 : 80
  const options: https.RequestOptions = {
    protocol: url.protocol,
    hostname,
    port,
    method: 'GET',
    path: `${url.pathname}${url.search}`,
    headers,
    lookup: pinnedLookup(address),
    signal,
  }
  // Happy Eyeballs would resolve again and could undo the pin.
  ;(options as https.RequestOptions & { autoSelectFamily?: boolean }).autoSelectFamily = false
  if (secure) options.servername = hostname
  const lib = secure ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.request(options, (incoming) => resolve(incoming))
    req.setTimeout(HEADER_TIMEOUT_MS)
    req.once('timeout', () => req.destroy(new Error('timeout')))
    req.once('error', reject)
    req.end()
  })
}

function decoded(upstream: http.IncomingMessage): Readable {
  const encoding = headerValue(upstream.headers['content-encoding']).toLowerCase()
  if (encoding.includes('gzip')) return upstream.pipe(zlib.createGunzip())
  if (encoding.includes('deflate')) return upstream.pipe(zlib.createInflate())
  if (encoding.includes('br')) return upstream.pipe(zlib.createBrotliDecompress())
  return upstream
}

async function readLimited(stream: Readable, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  const onAbort = () => stream.destroy()
  if (signal.aborted) stream.destroy()
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
      total += buf.length
      if (total > maxBytes) {
        stream.destroy()
        throw new Error('playlist too large')
      }
      chunks.push(buf)
    }
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
  return Buffer.concat(chunks)
}

function isPlaylistText(text: string): boolean {
  return text.replace(/^\uFEFF/, '').trimStart().startsWith('#EXTM3U')
}

export async function proxyMedia(req: Request, res: Response, lookup?: LookupFn): Promise<void> {
  const target = verifyPath(queryValue(req.query.exp), queryValue(req.query.sig), queryValue(req.query.u))
  if (!target) {
    plain(res, 403, '이 주소는 재생할 수 없어요.')
    return
  }

  const ctrl = new AbortController()
  const onClientGone = () => {
    if (!res.writableFinished) ctrl.abort()
  }
  res.on('close', onClientGone)
  let upstream: http.IncomingMessage | undefined
  const onAbort = () => upstream?.destroy()
  ctrl.signal.addEventListener('abort', onAbort)

  const headers: Record<string, string> = {
    'user-agent': UA,
    accept: '*/*',
    'accept-encoding': 'identity',
    connection: 'close',
  }
  const range = safeRange(headerValue(req.headers.range))
  if (range) headers.range = range

  try {
    const opened = await openUpstream(target, headers, ctrl.signal, lookup)
    if (!opened.ok) {
      plain(res, opened.status, opened.status === 403 ? '이 주소는 재생할 수 없어요.' : '방송 서버에 연결하지 못했어요.')
      return
    }
    upstream = opened.upstream.stream
    if (ctrl.signal.aborted) {
      upstream.destroy()
      return
    }
    const status = opened.upstream.status
    if (status < 200 || status >= 300) {
      upstream.destroy()
      plain(res, 502, '방송 서버에 연결하지 못했어요.')
      return
    }

    const rawType = headerValue(opened.upstream.headers['content-type'])
    const kind = classifyContentType(rawType)
    const playlist = kind === 'playlist' || (kind === null && !rawType && isHlsUrl(opened.upstream.finalUrl))
    if (playlist) {
      upstream.socket?.setTimeout(PLAYLIST_TIMEOUT_MS)
      const body = await readLimited(decoded(upstream), MAX_PLAYLIST_BYTES, ctrl.signal)
      if (!isPlaylistText(body.toString('utf8'))) {
        plain(res, 415, '이 형식은 재생할 수 없어요.')
        return
      }
      const rewritten = rewritePlaylist(body.toString('utf8'), opened.upstream.finalUrl, (url) => signPath(url))
      if (res.headersSent || res.writableEnded) return
      res.status(200)
      res.setHeader('content-type', 'application/vnd.apple.mpegurl; charset=utf-8')
      res.setHeader('x-content-type-options', 'nosniff')
      res.setHeader('cache-control', 'no-store')
      res.setHeader('content-security-policy', PROXY_CONTENT_SECURITY_POLICY)
      res.end(rewritten)
      return
    }

    if (kind !== 'media') {
      upstream.destroy()
      plain(res, 415, '이 형식은 재생할 수 없어요.')
      return
    }

    if (res.headersSent || res.writableEnded) {
      upstream.destroy()
      return
    }
    const mediaType = rawType.split(',')[0]?.split(';')[0]?.trim().toLowerCase() || 'application/octet-stream'
    res.status(status)
    res.setHeader('content-type', mediaType)
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('content-security-policy', PROXY_CONTENT_SECURITY_POLICY)
    const encoded = headerValue(opened.upstream.headers['content-encoding'])
    const length = headerValue(opened.upstream.headers['content-length'])
    if (!encoded && /^\d+$/.test(length)) res.setHeader('content-length', length)
    const contentRange = headerValue(opened.upstream.headers['content-range'])
    if (contentRange && /^bytes /i.test(contentRange) && !/[\r\n]/.test(contentRange)) {
      res.setHeader('content-range', contentRange)
    }
    if (headerValue(opened.upstream.headers['accept-ranges']) === 'bytes') res.setHeader('accept-ranges', 'bytes')
    upstream.socket?.setTimeout(STREAM_IDLE_MS)
    await pipeline(decoded(upstream), res)
  } catch {
    if (!ctrl.signal.aborted && !res.writableEnded && !res.headersSent) {
      plain(res, 502, '방송 서버에 연결하지 못했어요.')
    } else if (!res.writableEnded) {
      res.destroy()
    }
  } finally {
    res.off('close', onClientGone)
    ctrl.signal.removeEventListener('abort', onAbort)
  }
}
