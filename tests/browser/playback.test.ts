import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, copyFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'

const ARTIFACTS = '/opt/cursor/artifacts'
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

let server: ChildProcess | null = null
let browser: Browser | null = null
let base = ''

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => resolve())
  })
  const port = (probe.address() as AddressInfo).port
  await new Promise<void>((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())))
  return port
}

async function waitForServer(url: string) {
  const deadline = Date.now() + 20_000
  let last = 'no response'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
      last = `HTTP ${res.status}`
    } catch (error) {
      last = error instanceof Error ? error.message : 'fetch failed'
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`server did not start (${last})`)
}

function track(page: Page, bucket: string[]) {
  page.on('console', (msg) => {
    const text = msg.text()
    if (msg.type() === 'error' || /Content Security Policy|Refused to/.test(text)) bucket.push(`${msg.type()}: ${text}`)
  })
  page.on('pageerror', (error) => bucket.push(`pageerror: ${error.message}`))
}

async function openStation(page: Page, name: RegExp) {
  const listed = page.getByRole('button', { name })
  if (!(await listed.count())) {
    const back = page.getByRole('button', { name: '방송', exact: true })
    if (await back.count()) await back.click()
  }
  const button = page.getByRole('button', { name })
  await button.waitFor({ timeout: 15_000 })
  await button.click()
}

async function waitUntilPlaying(page: Page) {
  await page.waitForFunction(() => {
    const status = document.querySelector('.status')?.textContent ?? ''
    const media = document.querySelector('audio, video') as HTMLMediaElement | null
    return status.includes('재생 중') && !!media && !media.paused && media.currentTime > 0.2
  }, undefined, { timeout: 45_000 })
  const first = await page.evaluate(() => (document.querySelector('audio, video') as HTMLMediaElement).currentTime)
  await page.waitForTimeout(1200)
  const second = await page.evaluate(() => (document.querySelector('audio, video') as HTMLMediaElement).currentTime)
  assert.ok(second > first, `currentTime did not advance (${first} -> ${second})`)
}

before(async () => {
  await mkdir(ARTIFACTS, { recursive: true })
  const port = await freePort()
  base = `http://127.0.0.1:${port}`
  server = spawn('node', ['dist/server.js'], {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  server.stdout?.on('data', (chunk: Buffer) => {
    log += chunk.toString()
  })
  server.stderr?.on('data', (chunk: Buffer) => {
    log += chunk.toString()
  })
  server.once('exit', (code) => {
    if (code && code !== 0 && !log.includes('포켓FM')) log += `\nexit ${code}`
  })
  try {
    await waitForServer(`${base}/api/health`)
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error}\n${log}`)
  }
  browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  })
})

after(async () => {
  await browser?.close()
  if (server && !server.killed) server.kill('SIGTERM')
})

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${ARTIFACTS}/${name}.png`, fullPage: true })
}

test('two stations play, the LCD shows 음악 or 토크, and manual EQ leaves auto', { timeout: 120_000 }, async () => {
  const csp: string[] = []
  const context = await browser!.newContext({
    viewport: { width: 480, height: 960 },
    recordVideo: { dir: '/tmp/pocket-eq-video', size: { width: 480, height: 960 } },
  })
  const page = await context.newPage()
  track(page, csp)
  const mediaUrls: string[] = []
  page.on('response', (res) => {
    const url = res.url()
    if (/\.m3u8|\/api\/media|\/api\/resolve/.test(url)) mediaUrls.push(`${res.status()} ${url.slice(0, 180)}`)
  })
  await page.goto(base)
  await openStation(page, /KBS 쿨FM/)
  await waitUntilPlaying(page)
  const firstLabel = (await page.locator('.eq-mode').innerText()).trim()
  assert.match(firstLabel, /음악|토크/)
  const cross = await page.evaluate(() => (document.querySelector('audio, video') as HTMLMediaElement).crossOrigin)
  assert.equal(cross, 'anonymous')
  await shot(page, 'eq-kbs-cool')

  await page.locator('.eq-keys button', { hasText: '토크' }).click()
  await page.waitForFunction(() => document.querySelector('.eq-mode')?.getAttribute('data-eq-mode') === 'talk')
  assert.equal((await page.locator('.eq-mode').innerText()).trim(), '토크')
  await shot(page, 'eq-manual-talk')
  await page.locator('.eq-keys button', { hasText: '자동' }).click()
  await page.waitForFunction(() => document.querySelector('.eq-keys button.on')?.textContent?.includes('자동'))

  await openStation(page, /CBS 음악FM/)
  await waitUntilPlaying(page)
  const secondLabel = (await page.locator('.eq-mode').innerText()).trim()
  assert.match(secondLabel, /음악|토크/)
  await shot(page, 'eq-cbs-music')
  assert.deepEqual(csp.filter((line) => /Content Security Policy|Refused to/.test(line)), [])
  console.log('playback resources', mediaUrls.slice(0, 12).join('\n'))
  await context.close()
  const videos = (await readdir('/tmp/pocket-eq-video')).filter((name) => name.endsWith('.webm'))
  if (videos[0]) await copyFile(`/tmp/pocket-eq-video/${videos[0]}`, `${ARTIFACTS}/eq-playback.webm`)
})

test('iPhone Safari keeps playback and explains that EQ is unavailable', { timeout: 90_000 }, async () => {
  const csp: string[] = []
  const context: BrowserContext = await browser!.newContext({
    userAgent: IPHONE_UA,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  track(page, csp)
  await page.goto(base)
  await openStation(page, /SBS 파워FM/)
  await waitUntilPlaying(page)
  const notice = await page.locator('[data-eq-notice]').innerText()
  assert.match(notice, /아이폰·사파리/)
  const disabled = await page.locator('.eq-keys button:disabled').count()
  assert.equal(disabled, 4)
  const cross = await page.evaluate(() => (document.querySelector('audio, video') as HTMLMediaElement | null)?.getAttribute('crossorigin'))
  assert.equal(cross, null)
  await shot(page, 'eq-ios-notice')
  assert.deepEqual(csp.filter((line) => /Content Security Policy|Refused to/.test(line)), [])
  await context.close()
})
