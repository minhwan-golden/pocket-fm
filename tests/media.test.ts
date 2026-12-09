import assert from 'node:assert/strict'
import test from 'node:test'
import { isHlsUrl, preferHttps, sleepFadeVolume } from '../shared/media.ts'
import { extractHttpUrl, pickKbsUrls } from '../server/resolve.ts'
import { isBlockedHost, rewritePlaylist, signPath, verifyPath } from '../server/proxy.ts'
import { shouldDropBrowserStation } from '../server/radiobrowser.ts'

test('preferHttps keeps https ahead of http and drops junk', () => {
  const urls = preferHttps(['http://a.example/a', 'https://b.example/b', 'notaurl', 'https://b.example/b', 'http://a.example/a'])
  assert.deepEqual(urls, ['https://b.example/b', 'http://a.example/a'])
})

test('hls detection ignores query strings', () => {
  assert.equal(isHlsUrl('https://cdn.example/live/playlist.m3u8?token=1'), true)
  assert.equal(isHlsUrl('https://cdn.example/stream.mp3'), false)
})

test('sleep fade holds volume then falls to silence', () => {
  assert.equal(sleepFadeVolume(60_000, 15 * 60_000, 0.8), 0.8)
  assert.equal(sleepFadeVolume(0, 15 * 60_000, 0.8), 0)
  const mid = sleepFadeVolume(6_000, 15 * 60_000, 0.8)
  assert.ok(mid > 0 && mid < 0.8)
  const short = sleepFadeVolume(400, 2_000, 1)
  assert.ok(short > 0 && short < 1)
})

test('kbs payload prefers the radio mirror', () => {
  const urls = pickKbsUrls({
    channel_item: [
      { media_type: 'bora', service_url: 'http://legacy.example/bora.m3u8' },
      { media_type: 'radio', service_url: 'https://radio.example/live.m3u8' },
    ],
  })
  assert.deepEqual(urls, ['https://radio.example/live.m3u8', 'http://legacy.example/bora.m3u8'])
})

test('plain-text stream responses yield one url', () => {
  assert.equal(extractHttpUrl('  https://cdn.example/a.m3u8?token=abc  '), 'https://cdn.example/a.m3u8?token=abc')
  assert.equal(extractHttpUrl('no stream'), null)
})

test('signed media paths round-trip and reject private hosts', () => {
  const path = signPath('https://cdn.example/playlist.m3u8')
  const url = new URL(path, 'http://local')
  assert.equal(verifyPath(url.searchParams.get('exp'), url.searchParams.get('sig'), url.searchParams.get('u')), 'https://cdn.example/playlist.m3u8')
  assert.equal(verifyPath('1', 'nope', 'https://cdn.example/a'), null)
  assert.equal(isBlockedHost('127.0.0.1'), true)
  assert.equal(isBlockedHost('10.1.2.3'), true)
  assert.equal(isBlockedHost('::ffff:7f00:1'), true)
  assert.equal(isBlockedHost('[fd00::1]'), true)
  assert.equal(isBlockedHost('2130706433'), true)
  assert.equal(isBlockedHost('0x7f000001'), true)
  assert.equal(isBlockedHost('0177.0.0.1'), true)
  assert.equal(isBlockedHost('cdn.example'), false)
})

test('playlist rewrite points segments back at the proxy signer', () => {
  const body = ['#EXTM3U', '#EXT-X-MAP:URI="init.mp4"', 'seg-1.aac', '# comment'].join('\n')
  const rewritten = rewritePlaylist(body, 'https://cdn.example/live/playlist.m3u8', (target) => `/proxy?u=${encodeURIComponent(target)}`)
  assert.match(rewritten, /URI="\/proxy\?u=https%3A%2F%2Fcdn\.example%2Flive%2Finit\.mp4"/)
  assert.match(rewritten, /\/proxy\?u=https%3A%2F%2Fcdn\.example%2Flive%2Fseg-1\.aac/)
})

test('radio browser duplicates of tokenized majors are hidden', () => {
  assert.equal(shouldDropBrowserStation('KBS Cool FM'), true)
  assert.equal(shouldDropBrowserStation('SBS Power FM'), true)
  assert.equal(shouldDropBrowserStation('MBC충북 표준FM'), false)
  assert.equal(shouldDropBrowserStation('마포FM'), false)
})
