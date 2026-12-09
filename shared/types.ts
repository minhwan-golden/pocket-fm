export type StationSource = 'curated' | 'browser'

export type Station = {
  id: string
  source: StationSource
  name: string
  freq?: string
  city?: string
  group?: string
  favicon?: string
  codec?: string
  hls?: boolean
}

export type ResolvedStream = {
  id: string
  name: string
  kind: 'hls' | 'audio'
  urls: string[]
  proxyPaths: string[]
}
