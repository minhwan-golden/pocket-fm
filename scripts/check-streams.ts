import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { CURATED } from '../shared/stations.ts'
import { resolveId } from '../server/resolve.ts'

const exec = promisify(execFile)
const UA = 'PocketFM/1.0 stream check'

async function playlistOk(url: string): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal })
    const text = await res.text()
    if (!res.ok) return `HTTP ${res.status}`
    if (!text.includes('#EXTM3U')) return `not playlist ${res.headers.get('content-type')}`
    return 'playlist'
  } catch (error) {
    return error instanceof Error ? error.message : 'fetch failed'
  } finally {
    clearTimeout(timer)
  }
}

async function audioOk(url: string): Promise<string> {
  try {
    const { stdout } = await exec('ffprobe', [
      '-v', 'error',
      '-rw_timeout', '12000000',
      '-user_agent', UA,
      '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name',
      '-of', 'csv=p=0',
      '-read_intervals', '%+1',
      url,
    ], { timeout: 20_000 })
    const codec = stdout.trim().split('\n').find(Boolean)
    return codec ? `audio:${codec}` : 'no-audio'
  } catch (error) {
    const err = error as { stderr?: string; message?: string }
    return `ffprobe ${(err.stderr || err.message || 'fail').slice(0, 160)}`
  }
}

let failed = 0
for (const station of CURATED) {
  try {
    const resolved = await resolveId(station.id, true)
    const url = resolved.urls[0]
    if (!url) throw new Error('empty')
    const host = new URL(url).host
    const list = await playlistOk(url)
    const audio = list === 'playlist' ? await audioOk(url) : '-'
    const ok = list === 'playlist' && audio.startsWith('audio:')
    if (!ok) failed += 1
    console.log(`${ok ? 'OK ' : 'BAD'}\t${station.name}\tmirrors=${resolved.urls.length}\t${host}\t${list}\t${audio}`)
  } catch (error) {
    failed += 1
    console.log(`ERR\t${station.name}\t${error instanceof Error ? error.message : error}`)
  }
}
if (failed) {
  console.error(`${failed} station(s) failed`)
  process.exitCode = 1
}
