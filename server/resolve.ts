import { preferHttps, isHlsUrl } from '../shared/media.ts'
import { CURATED } from '../shared/stations.ts'
import { stationByUuid } from './radiobrowser.ts'

const UA =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 PocketFM/1.0'

export type ResolvedBody = {
  id: string
  name: string
  kind: 'hls' | 'audio'
  urls: string[]
}

type Provider = {
  kind: 'hls' | 'audio'
  get: () => Promise<string[]>
}

const cache = new Map<string, { at: number; value: ResolvedBody }>()
const TTL_MS = 15_000

async function getText(url: string, headers: Record<string, string> = {}, ms = 8_000): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: '*/*', ...headers },
      redirect: 'follow',
      signal: ctrl.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

export function extractHttpUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s"'<>]+/)
  if (!match) return null
  return match[0].replace(/&amp;/g, '&').replace(/[),.;]+$/, '')
}

type KbsItem = { media_type?: string; service_url?: string }

export function pickKbsUrls(data: { channel_item?: KbsItem[] | KbsItem }): string[] {
  const raw = data.channel_item
  const items = Array.isArray(raw) ? raw : raw ? [raw] : []
  const radios = items.filter((item) => item?.media_type === 'radio' && typeof item.service_url === 'string')
  const rest = items.filter((item) => item?.media_type !== 'radio' && typeof item.service_url === 'string')
  return preferHttps([...radios, ...rest].map((item) => item.service_url as string))
}

async function kbs(code: string): Promise<string[]> {
  const text = await getText(`https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/${code}`)
  const urls = pickKbsUrls(JSON.parse(text) as { channel_item?: KbsItem[] })
  if (!urls.length) throw new Error('KBS 주소 없음')
  return urls
}

async function mbc(channel: string): Promise<string[]> {
  const text = await getText(`https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=${channel}`)
  const url = extractHttpUrl(text)
  if (!url) throw new Error('MBC 주소 없음')
  return preferHttps([url])
}

async function sbs(mount: string, channel: string): Promise<string[]> {
  const text = await getText(`https://apis.sbs.co.kr/play-api/1.0/livestream/${mount}/${channel}?protocol=hls&ssl=Y`, {
    Origin: 'https://gorealraplayer.radio.sbs.co.kr',
    Referer: 'https://gorealraplayer.radio.sbs.co.kr/',
  })
  const url = extractHttpUrl(text)
  if (!url) throw new Error('SBS 주소 없음')
  return preferHttps([url])
}

async function ebsFm(): Promise<string[]> {
  const found: string[] = []
  try {
    const html = await getText('https://www.ebs.co.kr/onair?channelCodeString=radio', { Accept: 'text/html' })
    const live = html.match(/https:\/\/liveotu\.ebs\.co\.kr\/[^'"\s]+/)
    if (live) found.push(live[0])
    for (const match of html.matchAll(/https:\/\/ebsonair\.ebs\.co\.kr\/[^'"\s]+\.m3u8/g)) found.push(match[0])
  } catch {
    // The public playlist below still plays when the on-air page is a shell.
  }
  found.push('https://ebsonair.ebs.co.kr/fmradiofamilypc/familypc1m/playlist.m3u8')
  return preferHttps(found)
}

function direct(urls: string[]): Provider {
  return { kind: 'hls', get: async () => preferHttps(urls) }
}

const PROVIDERS: Record<string, Provider> = {
  'kbs-1r': { kind: 'hls', get: () => kbs('21') },
  'kbs-2r': { kind: 'hls', get: () => kbs('22') },
  'kbs-3r': { kind: 'hls', get: () => kbs('23') },
  'kbs-classic': { kind: 'hls', get: () => kbs('24') },
  'kbs-cool': { kind: 'hls', get: () => kbs('25') },
  'kbs-han': { kind: 'hls', get: () => kbs('26') },
  'mbc-sfm': { kind: 'hls', get: () => mbc('sfm') },
  'mbc-fm4u': { kind: 'hls', get: () => mbc('mfm') },
  'mbc-all': { kind: 'hls', get: () => mbc('chm') },
  'sbs-power': { kind: 'hls', get: () => sbs('powerpc', 'powerfm') },
  'sbs-love': { kind: 'hls', get: () => sbs('lovepc', 'lovefm') },
  'sbs-dmb': { kind: 'hls', get: () => sbs('sbsdmbpc', 'sbsdmb') },
  'ebs-fm': { kind: 'hls', get: ebsFm },
  'ebs-bandi': direct(['https://ebsonair.ebs.co.kr/cloud1/iradio/playlist.m3u8']),
  'cbs-sfm': direct(['https://m-aac.cbs.co.kr/mweb_cbs981/_definst_/cbs981.stream/playlist.m3u8']),
  'cbs-mfm': direct(['https://m-aac.cbs.co.kr/mweb_cbs939/_definst_/cbs939.stream/playlist.m3u8']),
  'cbs-joy': direct(['https://m-aac.cbs.co.kr/mweb_cbscmc/_definst_/cbscmc.stream/playlist.m3u8']),
  'tbs-fm': direct(['https://cdnfm.tbs.seoul.kr/tbs/_definst_/tbs_fm_web_360.smil/playlist.m3u8']),
  'tbs-efm': direct(['https://cdnefm.tbs.seoul.kr/tbs/_definst_/tbs_efm_web_360.smil/playlist.m3u8']),
  'tbn-gyeongin': direct(['https://www.tbn.it.kr/gyeongin/myStream/playlist.m3u8']),
  'ytn': direct(['https://radiolive.ytn.co.kr/radio/_definst_/20211118_fmlive/playlist.m3u8']),
  'gugak': direct(['https://mgugaklive.nowcdn.co.kr/gugakradio/gugakradio.stream/playlist.m3u8']),
}

async function resolveRadioBrowser(uuid: string): Promise<ResolvedBody> {
  const station = await stationByUuid(uuid)
  if (!station?.name) throw new Error('없는 방송')
  const urls = preferHttps([station.url_resolved, station.url].filter((url): url is string => typeof url === 'string'))
  if (!urls.length) throw new Error('주소 없음')
  const hls = station.hls === 1 || urls.some(isHlsUrl)
  return { id: `rb_${uuid}`, name: station.name, kind: hls ? 'hls' : 'audio', urls }
}

async function resolveUncached(id: string): Promise<ResolvedBody> {
  if (id.startsWith('rb_')) {
    const uuid = id.slice(3)
    if (!/^[0-9a-f-]{16,}$/i.test(uuid)) throw new Error('잘못된 아이디')
    return resolveRadioBrowser(uuid)
  }
  const station = CURATED.find((item) => item.id === id)
  const provider = PROVIDERS[id]
  if (!station || !provider) throw new Error('없는 방송')
  const urls = await provider.get()
  if (!urls.length) throw new Error('주소 없음')
  return { id, name: station.name, kind: provider.kind, urls }
}

export async function resolveId(id: string, fresh = false): Promise<ResolvedBody> {
  if (!fresh) {
    const hit = cache.get(id)
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  }
  const value = await resolveUncached(id)
  cache.set(id, { at: Date.now(), value })
  return value
}
