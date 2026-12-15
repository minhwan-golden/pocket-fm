import type { Station } from '../shared/types.ts'

const FAVORITES = 'pocketfm.v1.favorites'
const RECENT = 'pocketfm.v1.recent'
const VOLUME = 'pocketfm.v1.volume'
const CLICK = 'pocketfm.v1.click'
const LAST = 'pocketfm.v1.last'
const SAFARI = 'pocketfm.v1.safariDismissed'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function loadFavorites(): Station[] {
  return read<Station[]>(FAVORITES, [])
}

export function saveFavorites(list: Station[]) {
  localStorage.setItem(FAVORITES, JSON.stringify(list.slice(0, 40)))
}

export function loadRecent(): Station[] {
  return read<Station[]>(RECENT, [])
}

export function saveRecent(list: Station[]) {
  localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 16)))
}

export function loadVolume(): number {
  const value = read<number>(VOLUME, 0.8)
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : 0.8
}

export function saveVolume(value: number) {
  localStorage.setItem(VOLUME, JSON.stringify(value))
}

export function loadClick(): boolean {
  return localStorage.getItem(CLICK) === '1'
}

export function saveClick(on: boolean) {
  localStorage.setItem(CLICK, on ? '1' : '0')
}

export function loadLast(): Station | null {
  return read<Station | null>(LAST, null)
}

export function saveLast(station: Station) {
  localStorage.setItem(LAST, JSON.stringify(station))
}

export function loadSafariDismissed(): boolean {
  return localStorage.getItem(SAFARI) === '1'
}

export function saveSafariDismissed() {
  localStorage.setItem(SAFARI, '1')
}
