export type StationSource = 'curated' | 'browser'

export type Station = {
  id: string
  source: StationSource
  name: string
  freq?: string
  city?: string
  group?: string
  /** Radio-browser tag or a known curated genre. The EQ uses it as a hint. */
  genre?: string
  favicon?: string
  codec?: string
  hls?: boolean
  /** Radio Browser tag list, kept whole so EQ can read the genre. */
  tags?: string
  bitrate?: number
}

export type ResolvedStream = {
  id: string
  name: string
  kind: 'hls' | 'audio'
  urls: string[]
  proxyPaths: string[]
}
