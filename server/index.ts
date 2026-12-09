import express from 'express'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { NAME_TO_CODE } from '../shared/countries.ts'
import { securityHeaders } from './headers.ts'
import { createIpLimiter, limitRequests, type LimitOptions } from './limit.ts'
import { browse } from './radiobrowser.ts'
import { resolveId } from './resolve.ts'
import { proxyMedia, signPath } from './proxy.ts'

/** One listener refreshing an HLS fallback stays under this. Extra streams do not. */
export const MEDIA_LIMIT = { windowMs: 60_000, max: 120, concurrent: 4, globalConcurrent: 16 }
export const RESOLVE_LIMIT = { windowMs: 60_000, max: 30, concurrent: 5, globalConcurrent: 20 }

export type AppOptions = {
  mediaLimit?: LimitOptions
  resolveLimit?: LimitOptions
}

export function createApp(options: AppOptions = {}) {
  const app = express()
  app.disable('x-powered-by')
  // Render appends the client to X-Forwarded-For. Trust only that one hop so a
  // caller-supplied prefix cannot pick a fresh rate-limit bucket.
  app.set('trust proxy', 1)
  app.use(securityHeaders)

  const mediaLimiter = createIpLimiter(options.mediaLimit ?? MEDIA_LIMIT)
  const resolveLimiter = createIpLimiter(options.resolveLimit ?? RESOLVE_LIMIT)

  function text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : ''
  }

  function integer(value: unknown): number {
    const n = Number(value)
    return Number.isFinite(n) ? Math.trunc(n) : 0
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: '포켓FM' })
  })

  app.get('/api/browse', async (req, res) => {
    try {
      const countryRaw = text(req.query.country)
      const typedCode = NAME_TO_CODE[countryRaw]
      const countrycode = (text(req.query.countrycode) || typedCode || '').toUpperCase()
      const data = await browse({
        name: text(req.query.name),
        tag: text(req.query.tag),
        country: countrycode ? '' : countryRaw,
        countrycode,
        offset: Math.max(0, integer(req.query.offset)),
        limit: Math.min(50, Math.max(1, integer(req.query.limit) || 40)),
      })
      res.setHeader('cache-control', 'no-store')
      res.json(data)
    } catch (error) {
      console.error('browse failed', error instanceof Error ? error.message : error)
      res.status(502).json({ error: '방송 목록을 불러오지 못했어요.' })
    }
  })

  app.use('/api/resolve', limitRequests(resolveLimiter))
  app.get('/api/resolve/:id', async (req, res) => {
    try {
      const resolved = await resolveId(req.params.id, req.query.fresh === '1')
      res.setHeader('cache-control', 'no-store')
      res.json({
        ...resolved,
        proxyPaths: resolved.urls.map((url) => signPath(url)),
      })
    } catch (error) {
      console.error('resolve failed', req.params.id, error instanceof Error ? error.message : error)
      res.status(502).json({ error: '방송 주소를 새로 받지 못했어요.' })
    }
  })

  app.use('/api/media', limitRequests(mediaLimiter))
  app.get('/api/media', (req, res) => {
    void proxyMedia(req, res).catch((error: unknown) => {
      console.error('media proxy failed', error instanceof Error ? error.message : error)
      if (!res.headersSent) res.status(500).type('text/plain; charset=utf-8').end('방송 서버에 연결하지 못했어요.')
    })
  })

  if (process.env.NODE_ENV === 'production') {
    const here = path.dirname(fileURLToPath(import.meta.url))
    const clientDir = path.resolve(here, 'client')
    app.use(express.static(clientDir, { index: false }))
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDir, 'index.html'))
    })
  }

  return app
}

function isDirectRun(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  return import.meta.url === pathToFileURL(path.resolve(entry)).href
}

if (isDirectRun()) {
  const port = Number(process.env.PORT) || 8787
  createApp().listen(port, '0.0.0.0', () => {
    console.log(`포켓FM 서버 http://127.0.0.1:${port}`)
  })
}
