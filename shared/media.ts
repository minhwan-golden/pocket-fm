/** Prefer https, drop duplicates and non-http(s) values. Stable within each scheme. */
export function preferHttps(urls: string[]): string[] {
  const seen = new Set<string>()
  const https: string[] = []
  const http: string[] = []
  for (const raw of urls) {
    const url = raw.trim()
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)
    if (url.toLowerCase().startsWith('https://')) https.push(url)
    else http.push(url)
  }
  return [...https, ...http]
}

export function isHlsUrl(url: string): boolean {
  const path = url.split('?')[0]?.toLowerCase() ?? ''
  return path.endsWith('.m3u8') || path.endsWith('.m3u')
}

/**
 * Volume while a sleep timer is running.
 * Full volume until the fade window, then a linear fade to silence.
 * The fade is 30% of the timer, clamped between 0.8s and 12s.
 */
export function sleepFadeVolume(remainingMs: number, totalMs: number, userVolume: number): number {
  if (remainingMs <= 0) return 0
  const fadeMs = Math.min(12_000, Math.max(800, Math.round(totalMs * 0.3)))
  if (remainingMs >= fadeMs) return userVolume
  return userVolume * (remainingMs / fadeMs)
}

export function formatRemain(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}
