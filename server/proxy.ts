import crypto from 'node:crypto'
import type { Request, Response } from 'express'
import { Readable } from 'node:stream'
import { isHlsUrl } from '../shared/media.ts'

const SECRET = process.env.STREAM_SECRET || crypto.randomBytes(32).toString('hex')
const SIGN_TTL_MS = 6 * 60 * 60 * 1000
const UA =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 PocketFM/1.0'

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

export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.+$/, '').replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal') {
    return true
  }
  if (h === '0.0.0.0' || h === '::1' || h === '::') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!m) return false
  const a = Number(m[1])
  const b = Number(m[2])
  if ([a, b, Number(m[3]), Number(m[4])].some((n) => n > 255)) return true
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

export function rewritePlaylist(body: string, base: string, sign: (url: string) => string): string {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_all, uri: string) => {
          try {
            const abs = new URL(uri, base).href
            if (!/^https?:\/\//i.test(abs) || isBlockedUrl(abs)) return `URI="${uri}"`
            return `URI="${sign(abs)}"`
          } catch {
            return `URI="${uri}"`
          }
        })
      }
      try {
        const abs = new URL(trimmed, base).href
        if (!/^https?:\/\//i.test(abs) || isBlockedUrl(abs)) return line
        return sign(abs)
      } catch {
        return line
      }
    })
    .join('\n')
}

function queryValue(value: unknown): string {
  return typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : ''
}

export async function proxyMedia(req: Request, res: Response): Promise<void> {
  const target = verifyPath(queryValue(req.query.exp), queryValue(req.query.sig), queryValue(req.query.u))
  if (!target) {
    res.status(403).type('text/plain; charset=utf-8').send('이 주소는 재생할 수 없어요.')
    return
  }

  const headers: Record<string, string> = { 'User-Agent': UA, Accept: '*/*' }
  if (typeof req.headers.range === 'string') headers.Range = req.headers.range

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  let upstream: globalThis.Response
  try {
    upstream = await fetch(target, { headers, redirect: 'follow', signal: ctrl.signal })
  } catch {
    clearTimeout(timer)
    res.status(502).type('text/plain; charset=utf-8').send('방송 서버에 연결하지 못했어요.')
    return
  }
  clearTimeout(timer)

  const ctype = upstream.headers.get('content-type') || ''
  const playlist = /mpegurl|m3u8|scpls/i.test(ctype) || isHlsUrl(target)
  res.setHeader('cache-control', 'no-store')

  if (playlist) {
    const text = await upstream.text()
    const body = text.startsWith('#EXTM3U') || isHlsUrl(target) ? rewritePlaylist(text, target, (url) => signPath(url)) : text
    res.status(upstream.status)
    res.type('application/vnd.apple.mpegurl; charset=utf-8').send(body)
    return
  }

  res.status(upstream.status)
  if (ctype) res.setHeader('content-type', ctype)
  const len = upstream.headers.get('content-length')
  if (len) res.setHeader('content-length', len)
  const range = upstream.headers.get('content-range')
  if (range) res.setHeader('content-range', range)
  if (!upstream.body) {
    res.end()
    return
  }
  Readable.fromWeb(upstream.body as import('node:stream/web').ReadableStream).pipe(res)
}
