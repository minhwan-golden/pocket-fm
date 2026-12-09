import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NAME_TO_CODE } from '../shared/countries.ts'
import { browse } from './radiobrowser.ts'
import { resolveId } from './resolve.ts'
import { proxyMedia, signPath } from './proxy.ts'

const app = express()
app.disable('x-powered-by')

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

app.get('/api/media', (req, res) => {
  void proxyMedia(req, res)
})

if (process.env.NODE_ENV === 'production') {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const clientDir = path.resolve(here, 'client')
  app.use(express.static(clientDir, { index: false }))
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(clientDir, 'index.html'))
  })
}

const port = Number(process.env.PORT) || 8787
app.listen(port, '0.0.0.0', () => {
  console.log(`포켓FM 서버 http://127.0.0.1:${port}`)
})
