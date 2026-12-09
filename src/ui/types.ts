import type { Station } from '../../shared/types.ts'

export type SearchMode = 'name' | 'tag' | 'country'

export type Screen =
  | { kind: 'now' }
  | { kind: 'menu'; index: number }
  | { kind: 'stations'; index: number }
  | {
      kind: 'search'
      index: number
      mode: SearchMode
      q: string
      results: Station[]
      loading: boolean
      error: string | null
      searched: boolean
    }
  | { kind: 'favorites'; index: number }
  | { kind: 'recent'; index: number }
  | { kind: 'sleep'; index: number }
  | { kind: 'settings'; index: number }

export type Row =
  | { type: 'head'; label: string }
  | { type: 'station'; station: Station }
  | { type: 'action'; id: string; label: string }
  | { type: 'note'; label: string }

export function selectable(rows: Row[]): Array<Extract<Row, { type: 'station' | 'action' }>> {
  return rows.filter((row): row is Extract<Row, { type: 'station' | 'action' }> => row.type === 'station' || row.type === 'action')
}
