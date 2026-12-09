import type { ResolvedStream, Station } from '../shared/types.ts'

export async function resolveStation(id: string, fresh: boolean): Promise<ResolvedStream> {
  const res = await fetch(`/api/resolve/${encodeURIComponent(id)}${fresh ? '?fresh=1' : ''}`)
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new Error(body.error || '방송 주소를 받지 못했어요.')
  return body as ResolvedStream
}

export async function browseStations(params: URLSearchParams): Promise<{ stations: Station[]; more: boolean }> {
  const res = await fetch(`/api/browse?${params.toString()}`)
  const body = (await res.json().catch(() => ({}))) as { error?: string; stations?: Station[]; more?: boolean }
  if (!res.ok) throw new Error(body.error || '방송 목록을 불러오지 못했어요.')
  return { stations: body.stations ?? [], more: Boolean(body.more) }
}
