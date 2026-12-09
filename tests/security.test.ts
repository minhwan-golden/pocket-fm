import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'
import { after, before, describe, test } from 'node:test'
import type { AddressInfo } from 'node:net'
import { assessTarget, clearAddressCache, isBlockedHost, isBlockedIp } from '../server/guard.ts'
import { CONTENT_SECURITY_POLICY } from '../server/headers.ts'
import { createApp } from '../server/index.ts'
import { classifyContentType, openUpstream, rewritePlaylist, signPath } from '../server/proxy.ts'

/** Ordinary unicast address, bound only on loopback so the suite can dial a non-blocked target. */
const FIXTURE_IP = '51.15.180.20'

const HTML_BODY = '<!doctype html><html><body><script>alert(1)</script>SECRET_LEAKED</body></html>'
const TS_BODY = Buffer.concat([Buffer.from([0x47, 0x00, 0x11]), Buffer.alloc(185, 0x3a)])
const AAC_BODY = Buffer.concat([Buffer.from([0xff, 0xf1, 0x50, 0x80]), Buffer.alloc(64, 0x11)])
const MP3_BODY = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(128, 0x22), Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(256, 0x44)])

describe('media proxy hardening', { concurrency: false }, () => {
  let appServer: http.Server
  let fixture: http.Server
  let secret: http.Server
  let base = ''
  let fixturePort = 0
  let secretPort = 0
  let secretHits = 0
  let abortedInfinite = false

  before(async () => {
    await ensureFixtureIp()
    secretHits = 0
    abortedInfinite = false
    secret = http.createServer((req, res) => {
      secretHits += 1
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
      res.end(`SECRET_LEAKED ${req.url}`)
    })
    await listen(secret, '127.0.0.1')
    secretPort = portOf(secret)

    fixture = http.createServer((req, res) => {
      const path = req.url?.split('?')[0] ?? '/'
      if (path === '/html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(HTML_BODY)
        return
      }
      if (path === '/bounce') {
        res.writeHead(302, { location: `http://127.0.0.1:${secretPort}/secret` })
        res.end()
        return
      }
      if (path === '/bounce-mapped') {
        res.writeHead(302, { location: `http://[::ffff:7f00:1]:${secretPort}/secret` })
        res.end()
        return
      }
      if (path === '/bounce-nip') {
        res.writeHead(302, { location: `http://127.0.0.1.nip.io:${secretPort}/secret` })
        res.end()
        return
      }
      if (path === '/bounce-proto') {
        res.writeHead(302, { location: `//127.0.0.1:${secretPort}/secret` })
        res.end()
        return
      }
      if (path === '/loop') {
        res.writeHead(302, { location: '/loop' })
        res.end()
        return
      }
      if (path === '/redir-ok') {
        res.writeHead(302, { location: '/live.mp3' })
        res.end()
        return
      }
      if (path === '/playlist.m3u8') {
        const body = ['#EXTM3U', '#EXTINF:4,', 'seg.ts', '#EXTINF:4,', 'song.aac', 'http://127.0.0.1/secret'].join('\n')
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' })
        res.end(body)
        return
      }
      if (path === '/seg.ts') {
        res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': String(TS_BODY.length) })
        res.end(TS_BODY)
        return
      }
      if (path === '/song.aac') {
        res.writeHead(200, { 'content-type': 'audio/aac', 'content-length': String(AAC_BODY.length) })
        res.end(AAC_BODY)
        return
      }
      if (path === '/live.mp3') {
        res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': String(MP3_BODY.length) })
        res.end(MP3_BODY)
        return
      }
      if (path === '/who') {
        res.writeHead(200, { 'content-type': 'audio/mpeg' })
        res.end('PINNED_OK')
        return
      }
      if (path === '/infinite.mp3') {
        res.writeHead(200, { 'content-type': 'audio/mpeg' })
        const timer = setInterval(() => {
          if (!res.write(Buffer.alloc(1024, 0x55))) clearInterval(timer)
        }, 20)
        res.on('close', () => {
          clearInterval(timer)
          if (!res.writableFinished) abortedInfinite = true
        })
        return
      }
      if (path === '/hang') return
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('missing')
    })
    await listen(fixture, FIXTURE_IP)
    fixturePort = portOf(fixture)

    const app = createApp()
    appServer = app.listen(0, '127.0.0.1')
    await onceListening(appServer)
    base = `http://127.0.0.1:${portOf(appServer)}`
  })

  after(async () => {
    secret.closeAllConnections()
    fixture.closeAllConnections()
    appServer.closeAllConnections()
    await Promise.all([closeServer(secret), closeServer(fixture), closeServer(appServer)])
  })

  test('blocks mapped ipv6, unique-local, metadata, and odd encodings before dialing', async () => {
    const beforeHits = secretHits
    const attacks = [
      `http://[::ffff:7f00:1]:${secretPort}/secret`,
      `http://[::ffff:169.254.169.254]/latest/meta-data/`,
      `http://[fd00::1]/`,
      `http://[::7f00:1]:${secretPort}/secret`,
      `http://[2002:7f00:1::]/`,
      `http://[64:ff9b::127.0.0.1]/`,
      `http://2130706433:${secretPort}/secret`,
      `http://0x7f000001:${secretPort}/secret`,
      `http://0177.0.0.1:${secretPort}/secret`,
      `http://127.1:${secretPort}/secret`,
      `http://127.0.0.1.nip.io:${secretPort}/secret`,
      'http://metadata.google.internal/',
      'http://printer/admin',
    ]
    for (const target of attacks) {
      const res = await signedFetch(base, target)
      const body = await res.text()
      assert.equal(res.status, 403, target)
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
      assert.equal(body.includes('SECRET_LEAKED'), false, target)
    }
    assert.equal(secretHits, beforeHits)
  })

  test('does not follow a redirect onto loopback, mapped ipv6, or a nip.io name', async () => {
    const beforeHits = secretHits
    for (const path of ['/bounce', '/bounce-mapped', '/bounce-nip', '/bounce-proto']) {
      const res = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}${path}`)
      const body = await res.text()
      assert.equal(res.status, 403, path)
      assert.equal(body.includes('SECRET_LEAKED'), false, path)
    }
    assert.equal(secretHits, beforeHits)
  })

  test('stops redirect loops', async () => {
    const res = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/loop`)
    assert.equal(res.status, 502)
    assert.equal((await res.text()).includes('SECRET_LEAKED'), false)
  })

  test('rejects an upstream html document instead of serving the script', async () => {
    const local = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/html`)
    const localBody = await local.text()
    assert.equal(local.status, 415)
    assert.equal(local.headers.get('x-content-type-options'), 'nosniff')
    assert.match(local.headers.get('content-type') || '', /^text\/plain/)
    assert.equal(localBody.includes('<script'), false)
    assert.equal(localBody.includes('SECRET_LEAKED'), false)

    const remote = await signedFetch(base, 'https://example.com/')
    const remoteBody = await remote.text()
    assert.equal(remote.status, 415)
    assert.equal(remote.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(remoteBody.toLowerCase().includes('<html'), false)
    assert.equal(remoteBody.toLowerCase().includes('<script'), false)
  })

  test('aborts the upstream stream when the client disconnects', async () => {
    abortedInfinite = false
    const ctrl = new AbortController()
    const res = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/infinite.mp3`, { signal: ctrl.signal })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.match(res.headers.get('content-type') || '', /^audio\/mpeg/)
    const reader = res.body?.getReader()
    assert.ok(reader)
    const first = await reader.read()
    assert.equal(first.done, false)
    ctrl.abort()
    await reader.cancel().catch(() => undefined)
    const deadline = Date.now() + 2_000
    while (!abortedInfinite && Date.now() < deadline) await delay(20)
    assert.equal(abortedInfinite, true)
  })

  test('gives up when the upstream sends no headers', { timeout: 20_000 }, async () => {
    const started = Date.now()
    const res = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/hang`)
    const elapsed = Date.now() - started
    assert.equal(res.status, 502)
    assert.ok(elapsed >= 8_000 && elapsed < 16_000, `elapsed ${elapsed}`)
  })

  test('pins the dialed address so a later DNS answer cannot retarget the connection', async () => {
    const beforeHits = secretHits
    let lookups = 0
    const opened = await openUpstream(
      `http://rebind.invalid:${fixturePort}/who`,
      { accept: '*/*' },
      AbortSignal.timeout(5_000),
      async () => {
        lookups += 1
        return lookups === 1 ? [FIXTURE_IP] : ['127.0.0.1']
      },
    )
    assert.equal(opened.ok, true)
    if (!opened.ok) return
    const body = await readStream(opened.upstream.stream)
    assert.equal(body.toString(), 'PINNED_OK')
    assert.equal(lookups, 1)
    assert.equal(secretHits, beforeHits)
  })

  test('proxies a playlist, an aac segment, an mpeg-ts segment, and an mp3', async () => {
    const playlistRes = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/playlist.m3u8`)
    const playlist = await playlistRes.text()
    assert.equal(playlistRes.status, 200)
    assert.match(playlistRes.headers.get('content-type') || '', /mpegurl/)
    assert.equal(playlistRes.headers.get('x-content-type-options'), 'nosniff')
    assert.match(playlist, /#EXTM3U/)
    assert.equal(playlist.includes('127.0.0.1'), false)
    const lines = playlist.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('/api/media'))
    assert.equal(lines.length, 2)

    const segment = await fetch(base + lines[0])
    const segmentBody = Buffer.from(await segment.arrayBuffer())
    assert.equal(segment.status, 200)
    assert.match(segment.headers.get('content-type') || '', /^video\/mp2t/)
    assert.equal(segment.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(segmentBody[0], 0x47)
    assert.equal(segmentBody.equals(TS_BODY), true)

    const aac = await fetch(base + lines[1])
    const aacBody = Buffer.from(await aac.arrayBuffer())
    assert.equal(aac.status, 200)
    assert.match(aac.headers.get('content-type') || '', /^audio\/aac/)
    assert.equal(aacBody.equals(AAC_BODY), true)

    const direct = await signedFetch(base, `http://51.15.180.20.nip.io:${fixturePort}/live.mp3`)
    const mp3 = Buffer.from(await direct.arrayBuffer())
    assert.equal(direct.status, 200)
    assert.match(direct.headers.get('content-type') || '', /^audio\/mpeg/)
    assert.equal(mp3.equals(MP3_BODY), true)

    const redirected = await signedFetch(base, `http://${FIXTURE_IP}:${fixturePort}/redir-ok`)
    assert.equal(redirected.status, 200)
    assert.match(redirected.headers.get('content-type') || '', /^audio\/mpeg/)
    assert.equal(Buffer.from(await redirected.arrayBuffer()).equals(MP3_BODY), true)
  })

  test('rate limits /api/media per client ip and ignores a spoofed forwarded-for prefix', async () => {
    const limited = createApp({ mediaLimit: { windowMs: 60_000, max: 3, concurrent: 10 } })
    const server = limited.listen(0, '127.0.0.1')
    await onceListening(server)
    const url = `http://127.0.0.1:${portOf(server)}`
    try {
      const statuses: number[] = []
      for (let i = 0; i < 3; i += 1) {
        const res = await signedFetch(url, 'http://127.0.0.1/nope', { headers: { 'x-forwarded-for': '203.0.113.50' } })
        statuses.push(res.status)
        await res.arrayBuffer()
      }
      assert.deepEqual(statuses, [403, 403, 403])
      const blocked = await signedFetch(url, 'http://127.0.0.1/nope', {
        headers: { 'x-forwarded-for': '9.9.9.9, 203.0.113.50' },
      })
      assert.equal(blocked.status, 429)
      assert.ok(Number(blocked.headers.get('retry-after')) >= 1)
      const other = await signedFetch(url, 'http://127.0.0.1/nope', { headers: { 'x-forwarded-for': '203.0.113.51' } })
      assert.equal(other.status, 403)
    } finally {
      server.closeAllConnections()
      await closeServer(server)
    }
  })

  test('caps concurrent /api/media streams per client ip', async () => {
    const limited = createApp({ mediaLimit: { windowMs: 60_000, max: 100, concurrent: 2 } })
    const server = limited.listen(0, '127.0.0.1')
    await onceListening(server)
    const url = `http://127.0.0.1:${portOf(server)}`
    const ctrls = [new AbortController(), new AbortController()]
    try {
      const open = await Promise.all(ctrls.map((ctrl) => signedFetch(url, `http://${FIXTURE_IP}:${fixturePort}/infinite.mp3`, { signal: ctrl.signal })))
      assert.deepEqual(open.map((res) => res.status), [200, 200])
      const readers = open.map((res) => res.body?.getReader())
      assert.equal(readers.every(Boolean), true)
      await Promise.all(readers.map((reader) => reader!.read()))
      const extra = await signedFetch(url, `http://${FIXTURE_IP}:${fixturePort}/infinite.mp3`)
      assert.equal(extra.status, 429)
      await extra.arrayBuffer()
      ctrls[0]!.abort()
      await readers[0]!.cancel().catch(() => undefined)
      const deadline = Date.now() + 2_000
      let allowed = 0
      while (Date.now() < deadline) {
        const retry = await signedFetch(url, `http://${FIXTURE_IP}:${fixturePort}/live.mp3`)
        allowed = retry.status
        await retry.arrayBuffer()
        if (allowed === 200) break
        await delay(30)
      }
      assert.equal(allowed, 200)
    } finally {
      ctrls.forEach((ctrl) => ctrl.abort())
      server.closeAllConnections()
      await closeServer(server)
    }
  })

  test('rate limits /api/resolve per client ip', async () => {
    const limited = createApp({ resolveLimit: { windowMs: 60_000, max: 2, concurrent: 5 } })
    const server = limited.listen(0, '127.0.0.1')
    await onceListening(server)
    const url = `http://127.0.0.1:${portOf(server)}`
    try {
      const first = await fetch(`${url}/api/resolve/missing-station`)
      const second = await fetch(`${url}/api/resolve/missing-station`)
      const third = await fetch(`${url}/api/resolve/missing-station`)
      assert.equal(first.status, 502)
      assert.equal(second.status, 502)
      assert.equal(third.status, 429)
    } finally {
      server.closeAllConnections()
      await closeServer(server)
    }
  })

  test('health stays ok and security headers cover the app', async () => {
    const res = await fetch(`${base}/api/health`)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true, name: '포켓FM' })
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('x-frame-options'), 'DENY')
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')
    const csp = res.headers.get('content-security-policy') || ''
    assert.match(csp, /script-src 'self'/)
    assert.equal(csp.includes('unsafe-inline'), false)
    assert.equal(csp.includes('unsafe-eval'), false)
    assert.match(csp, /media-src[^;]*blob:/)
    assert.match(csp, /media-src[^;]*data:/)
    assert.match(csp, /media-src[^;]*https:/)
    assert.match(csp, /connect-src[^;]*https:/)
    assert.match(csp, /worker-src[^;]*blob:/)
    assert.match(csp, /frame-ancestors 'none'/)
    assert.equal(res.headers.get('strict-transport-security'), null)

    const secure = await fetch(`${base}/api/health`, { headers: { 'x-forwarded-proto': 'https' } })
    assert.equal(secure.status, 200)
    assert.match(secure.headers.get('strict-transport-security') || '', /max-age=15552000/)
    await secure.arrayBuffer()
  })

  test('live KBS, SBS, and CBS playlists and segments still proxy', { timeout: 40_000 }, async () => {
    await followStation(base, 'kbs-1r')
    await followStation(base, 'sbs-power')
    const cbs = signPath('https://m-aac.cbs.co.kr/mweb_cbs981/_definst_/cbs981.stream/playlist.m3u8')
    await followProxied(base, cbs)
  })

  test('a live mp3 stream still proxies', { timeout: 20_000 }, async () => {
    const ctrl = new AbortController()
    const res = await signedFetch(base, 'https://ice1.somafm.com/groovesalad-128-mp3', { signal: ctrl.signal })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') || '', /^audio\/mpeg/)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    const reader = res.body?.getReader()
    assert.ok(reader)
    const chunk = await reader.read()
    assert.equal(chunk.done, false)
    const bytes = Buffer.from(chunk.value ?? [])
    assert.ok(bytes.length > 0)
    assert.ok(bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 0xff)
    ctrl.abort()
    await reader.cancel().catch(() => undefined)
  })
})

test('address classification covers the ranges the string check missed', () => {
  const blocked = [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.100.100.200',
    '0.0.0.0',
    '255.255.255.255',
    '224.0.0.1',
    '2130706433',
    '0x7f000001',
    '0177.0.0.1',
    '127.1',
    '::1',
    '::',
    '::ffff:7f00:1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::7f00:1',
    'fd00::1',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '2002:7f00:1::',
    '64:ff9b::7f00:1',
    'localhost',
    'foo.local',
    'metadata.google.internal',
    'box.internal',
  ]
  for (const host of blocked) assert.equal(isBlockedHost(host), true, host)
  assert.equal(isBlockedHost('cdn.example'), false)
  assert.equal(isBlockedHost('1.1.1.1'), false)
  assert.equal(isBlockedHost('8.8.8.8'), false)
  assert.equal(isBlockedIp('2001:4860:4860::8888'), false)
  assert.equal(classifyContentType('text/html; charset=utf-8'), null)
  assert.equal(classifyContentType('application/x-mpegURL'), 'playlist')
  assert.equal(classifyContentType('application/vnd.apple.mpegurl'), 'playlist')
  assert.equal(classifyContentType('audio/mpegurl'), 'playlist')
  assert.equal(classifyContentType('audio/mpeg'), 'media')
  assert.equal(classifyContentType('audio/aac'), 'media')
  assert.equal(classifyContentType('video/MP2T'), 'media')
  assert.match(CONTENT_SECURITY_POLICY, /script-src 'self'/)
})

test('dns answers that include a blocked address are rejected', async () => {
  clearAddressCache()
  const loop = await assessTarget('http://evil.example/a', async () => ['127.0.0.1'])
  assert.deepEqual(loop, { ok: false, status: 403 })
  const mixed = await assessTarget('http://mixed.example/a', async () => ['1.1.1.1', '10.0.0.1'])
  assert.deepEqual(mixed, { ok: false, status: 403 })
  const mapped = await assessTarget('http://mapped.example/a', async () => ['::ffff:7f00:1'])
  assert.deepEqual(mapped, { ok: false, status: 403 })
  const ok = await assessTarget('http://cdn.example/a.mp3', async () => ['1.1.1.1'])
  assert.equal(ok.ok, true)
  if (ok.ok) assert.equal(ok.address, '1.1.1.1')
})

test('playlist rewrite drops blocked targets', () => {
  const body = ['#EXTM3U', '#EXT-X-KEY:METHOD=AES-128,URI="http://127.0.0.1/key"', 'seg.ts', 'http://[fd00::1]/x'].join('\n')
  const rewritten = rewritePlaylist(body, 'https://cdn.example/live/playlist.m3u8', (target) => `/proxy?u=${encodeURIComponent(target)}`)
  assert.match(rewritten, /URI=""/)
  assert.match(rewritten, /\/proxy\?u=https%3A%2F%2Fcdn\.example%2Flive%2Fseg\.ts/)
  assert.equal(rewritten.includes('127.0.0.1'), false)
  assert.equal(rewritten.includes('fd00'), false)
})

async function followStation(base: string, id: string) {
  const resolved = await fetch(`${base}/api/resolve/${id}`)
  assert.equal(resolved.status, 200, id)
  const body = (await resolved.json()) as { proxyPaths?: string[] }
  assert.ok(body.proxyPaths?.length, id)
  await followProxied(base, body.proxyPaths[0]!)
}

async function followProxied(base: string, start: string) {
  let path = start
  for (let hop = 0; hop < 4; hop += 1) {
    const res = await fetch(base + path)
    const type = res.headers.get('content-type') || ''
    const bytes = Buffer.from(await res.arrayBuffer())
    assert.equal(res.status, 200, path.slice(0, 80))
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(type.includes('text/html'), false)
    const text = bytes.toString('utf8')
    if (type.includes('mpegurl') || text.trimStart().startsWith('#EXTM3U')) {
      assert.match(text, /#EXTM3U/)
      const next = text.split(/\r?\n/).map((line) => line.trim()).find((line) => line.startsWith('/api/media'))
      assert.ok(next, text.slice(0, 200))
      path = next
      continue
    }
    assert.match(type, /^(audio\/|video\/mp2t|video\/mp4|application\/mp4)/)
    assert.ok(bytes.length > 64)
    return
  }
  throw new Error('playlist chain did not reach a segment')
}

async function signedFetch(base: string, target: string, init?: RequestInit) {
  return fetch(base + signPath(target), init)
}

function readStream(stream: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    stream.on('data', (chunk: Buffer) => chunks.push(chunk))
    stream.on('end', () => resolve(Buffer.concat(chunks)))
    stream.on('error', reject)
  })
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function portOf(server: http.Server): number {
  const address = server.address() as AddressInfo
  return address.port
}

function listen(server: http.Server, host: string) {
  return new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, host, () => resolve())
  })
}

function onceListening(server: http.Server) {
  if (server.listening) return Promise.resolve()
  return new Promise<void>((resolve) => server.once('listening', () => resolve()))
}

function closeServer(server: http.Server) {
  return new Promise<void>((resolve) => server.close(() => resolve()))
}

async function ensureFixtureIp() {
  if (await canBind(FIXTURE_IP)) return
  const args = ['addr', 'add', `${FIXTURE_IP}/32`, 'dev', 'lo']
  const ip = spawnSync('/usr/sbin/ip', args, { encoding: 'utf8' })
  if (ip.status !== 0) spawnSync('sudo', ['-n', '/usr/sbin/ip', ...args], { encoding: 'utf8' })
  if (!(await canBind(FIXTURE_IP))) throw new Error(`bind ${FIXTURE_IP} on lo before running proxy tests`)
}

function canBind(ip: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer()
    probe.once('error', () => resolve(false))
    probe.listen(0, ip, () => probe.close(() => resolve(true)))
  })
}
