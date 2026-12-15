import type { Station } from '../shared/types.ts'
import { countryLabel } from '../shared/countries.ts'

const BASES = [
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
]

const UA = 'pocketfm/1.0 (korean retro radio pwa)'

let goodBase: string | null = null

type RbStation = {
  stationuuid?: string
  name?: string
  url?: string
  url_resolved?: string
  favicon?: string
  country?: string
  countrycode?: string
  tags?: string
  codec?: string
  hls?: number
  bitrate?: number
}

const DROP_NAME = [
  /^kbs\s*classic fm$/i,
  /^kbs\s*cool fm$/i,
  /^kbs\s*해피\s*fm$/i,
  /^kbs해피fm$/i,
  /^kbs\s*happy fm$/i,
  /^kbs\s*1라디오$/i,
  /^kbs\s*2라디오$/i,
  /^sbs\s*power fm$/i,
  /^sbs\s*love fm$/i,
  /^ytn\s*라디오$/i,
  /^ebs\s*fm$/i,
  /^cbs\s*음악\s*fm$/i,
  /^tbn\s*교통방송$/i,
]

export function shouldDropBrowserStation(name: string): boolean {
  const trimmed = name.trim()
  return DROP_NAME.some((re) => re.test(trimmed))
}

export async function rbGet<T>(path: string): Promise<T> {
  const bases = goodBase ? [goodBase, ...BASES.filter((b) => b !== goodBase)] : BASES
  let last = 'radio browser unavailable'
  for (const base of bases) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 10_000)
    try {
      const res = await fetch(base + path, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: ctrl.signal,
      })
      if (!res.ok) {
        last = `HTTP ${res.status}`
        continue
      }
      goodBase = base
      return (await res.json()) as T
    } catch (error) {
      last = error instanceof Error ? error.message : 'fetch failed'
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(last)
}

function firstTag(tags?: string): string | undefined {
  const tag = tags?.split(',').map((t) => t.trim()).find(Boolean)
  return tag || undefined
}

export function toStation(raw: RbStation): Station | null {
  if (!raw.stationuuid || !raw.name) return null
  if (shouldDropBrowserStation(raw.name)) return null
  const favicon = typeof raw.favicon === 'string' && raw.favicon.startsWith('https://') ? raw.favicon : undefined
  return {
    id: `rb_${raw.stationuuid}`,
    source: 'browser',
    name: raw.name,
    freq: firstTag(raw.tags),
    genre: firstTag(raw.tags),
    city: countryLabel(raw.countrycode, raw.country),
    group: '라디오 브라우저',
    favicon,
    codec: raw.codec || undefined,
    hls: raw.hls === 1,
    tags: raw.tags?.trim() || undefined,
    bitrate: typeof raw.bitrate === 'number' && raw.bitrate > 0 ? raw.bitrate : undefined,
  }
}

export type BrowseQuery = {
  name?: string
  tag?: string
  country?: string
  countrycode?: string
  offset: number
  limit: number
}

export async function browse(query: BrowseQuery): Promise<{ stations: Station[]; more: boolean }> {
  const params = new URLSearchParams()
  if (query.name) params.set('name', query.name.slice(0, 80))
  if (query.tag) params.set('tag', query.tag.slice(0, 40))
  if (query.country) params.set('country', query.country.slice(0, 40))
  if (query.countrycode) params.set('countrycode', query.countrycode.slice(0, 8))
  params.set('hidebroken', 'true')
  params.set('order', 'votes')
  params.set('reverse', 'true')
  params.set('offset', String(Math.max(0, query.offset)))
  params.set('limit', String(query.limit))
  const list = await rbGet<RbStation[]>(`/json/stations/search?${params.toString()}`)
  const stations = (Array.isArray(list) ? list : []).map(toStation).filter((s): s is Station => s !== null)
  return { stations, more: Array.isArray(list) && list.length === query.limit }
}

export async function stationByUuid(uuid: string): Promise<RbStation | null> {
  const list = await rbGet<RbStation[]>(`/json/stations/byuuid/${encodeURIComponent(uuid)}`)
  return Array.isArray(list) ? list[0] ?? null : null
}
