import { useEffect, useMemo, useState } from 'react'
import { CURATED } from '../../shared/stations.ts'
import { NAME_TO_CODE } from '../../shared/countries.ts'
import type { Station } from '../../shared/types.ts'
import { browseStations } from '../api.ts'
import { blip } from '../click.ts'
import { usePlayer } from '../player/PlayerProvider.tsx'
import { loadClick, saveClick } from '../storage.ts'
import { Lcd } from './Lcd.tsx'
import { selectable, type Row, type Screen } from './types.ts'
import { Wheel } from './Wheel.tsx'

export function Device() {
  const player = usePlayer()
  const [stack, setStack] = useState<Screen[]>([{ kind: 'stations', index: 0 }])
  const [kr, setKr] = useState<Station[]>([])
  const [krLoading, setKrLoading] = useState(true)
  const [krError, setKrError] = useState<string | null>(null)
  const [krMore, setKrMore] = useState(false)
  const [krOffset, setKrOffset] = useState(0)
  const [clickOn, setClickOn] = useState(() => loadClick())
  const [volumeToast, setVolumeToast] = useState<number | null>(null)
  const screen = stack[stack.length - 1] ?? { kind: 'stations', index: 0 }

  useEffect(() => {
    void loadKr(0, false)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (event.key === 'Escape') target.blur()
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        step(1)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        step(-1)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        activate()
      } else if (event.key === ' ') {
        event.preventDefault()
        blip()
        player.toggle()
      } else if (event.key === 'Escape' || event.key === 'Backspace') {
        event.preventDefault()
        onMenu()
      } else if (event.key === '+' || event.key === '=') {
        changeVolume(1)
      } else if (event.key === '-' || event.key === '_') {
        changeVolume(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function loadKr(offset: number, append: boolean) {
    setKrLoading(true)
    setKrError(null)
    try {
      const params = new URLSearchParams({ countrycode: 'KR', offset: String(offset), limit: '40' })
      const data = await browseStations(params)
      setKr((prev) => {
        const merged = append ? [...prev] : []
        for (const station of data.stations) {
          if (!merged.some((item) => item.id === station.id) && !CURATED.some((item) => item.id === station.id)) {
            merged.push(station)
          }
        }
        return merged
      })
      setKrOffset(offset + 40)
      setKrMore(data.more)
    } catch (error) {
      setKrError(error instanceof Error ? error.message : '방송 목록을 불러오지 못했어요.')
    } finally {
      setKrLoading(false)
    }
  }

  const rows = useMemo(() => buildRows(screen, kr, krLoading, krError, krMore, player.favorites, player.recent, player.state.sleepRemainingMs, clickOn), [screen, kr, krLoading, krError, krMore, player.favorites, player.recent, player.state.sleepRemainingMs, clickOn])
  const choices = selectable(rows)
  const index = Math.min(screen.kind === 'now' ? 0 : screen.index, Math.max(0, choices.length - 1))

  function patch(next: Screen) {
    setStack((prev) => [...prev.slice(0, -1), next])
  }

  function push(next: Screen) {
    setStack((prev) => [...prev, next])
  }

  function step(delta: number) {
    blip()
    if (screen.kind === 'now') {
      player.skip(delta)
      return
    }
    const count = Math.max(1, choices.length)
    const next = Math.max(0, Math.min(count - 1, index + delta))
    patch({ ...screen, index: next })
  }

  function playStation(station: Station, queue: Station[]) {
    blip()
    player.play(station, queue)
    setStack([{ kind: 'now' }])
  }

  function activate() {
    if (screen.kind === 'now') {
      blip()
      player.toggle()
      return
    }
    const row = choices[index]
    if (!row) return
    if (row.type === 'station') {
      playStation(row.station, queueFor(screen, row.station, kr, player.favorites, player.recent))
      return
    }
    blip()
    runAction(row.id)
  }

  function runAction(id: string) {
    if (id === 'now') setStack([{ kind: 'now' }])
    else if (id === 'stations') push({ kind: 'stations', index: 0 })
    else if (id === 'search') push({ kind: 'search', index: 0, mode: 'name', q: '', results: [], loading: false, error: null, searched: false })
    else if (id === 'favorites') push({ kind: 'favorites', index: 0 })
    else if (id === 'recent') push({ kind: 'recent', index: 0 })
    else if (id === 'sleep') push({ kind: 'sleep', index: 0 })
    else if (id === 'settings') push({ kind: 'settings', index: 0 })
    else if (id === 'retry-kr') void loadKr(0, false)
    else if (id === 'more-kr') void loadKr(krOffset, true)
    else if (id === 'run-search' && screen.kind === 'search') void runSearch(screen)
    else if (id === 'click') {
      const next = !clickOn
      setClickOn(next)
      saveClick(next)
    } else if (id.startsWith('sleep-')) {
      const minutes = Number(id.slice(6))
      if (minutes === 0) player.clearSleep()
      else player.startSleep(minutes)
      setStack([{ kind: 'now' }])
    }
  }

  async function runSearch(current: Extract<Screen, { kind: 'search' }>) {
    const q = current.q.trim()
    if (!q) {
      patch({ ...current, error: '검색어를 입력해 주세요.', searched: true, results: [] })
      return
    }
    patch({ ...current, loading: true, error: null })
    const params = new URLSearchParams({ limit: '40' })
    if (current.mode === 'name') params.set('name', q)
    if (current.mode === 'tag') params.set('tag', q)
    if (current.mode === 'country') {
      const code = NAME_TO_CODE[q] || (/^[a-z]{2}$/i.test(q) ? q.toUpperCase() : '')
      if (code) params.set('countrycode', code)
      else params.set('country', q)
    }
    try {
      const data = await browseStations(params)
      setStack((prev) => {
        const top = prev[prev.length - 1]
        if (!top || top.kind !== 'search') return prev
        return [...prev.slice(0, -1), { ...top, loading: false, searched: true, results: data.stations, error: null, index: 0 }]
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : '검색에 실패했어요.'
      setStack((prev) => {
        const top = prev[prev.length - 1]
        if (!top || top.kind !== 'search') return prev
        return [...prev.slice(0, -1), { ...top, loading: false, searched: true, error: message }]
      })
    }
  }

  function onMenu() {
    blip()
    setStack((prev) => {
      const top = prev[prev.length - 1]
      if (!top) return [{ kind: 'stations', index: 0 }]
      if (top.kind === 'menu') return prev.length > 1 ? prev.slice(0, -1) : [{ kind: 'now' }]
      if (prev.length > 1) return prev.slice(0, -1)
      return [...prev, { kind: 'menu', index: 0 }]
    })
  }

  function changeVolume(delta: number) {
    blip()
    const next = player.bumpVolume(delta * 0.05)
    setVolumeToast(next)
    window.setTimeout(() => setVolumeToast((current) => (current === next ? null : current)), 900)
  }

  const playing = player.state.status === 'playing' || player.state.status === 'buffering' || player.state.status === 'resolving'
  const led = player.state.status === 'error' ? 'err' : player.state.status === 'playing' ? 'on' : player.state.status === 'buffering' || player.state.status === 'resolving' ? 'wait' : ''

  return (
    <div className="stage">
      <div className="device">
        <div className="screw a" />
        <div className="screw b" />
        <div className="screw c" />
        <div className="screw d" />
        <div className="topline">
          <div className="brand">POCKET<span>FM</span></div>
          <div className="model">PF-2004</div>
          <div className={`led ${led}`} />
        </div>
        <div className="grill" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} />)}</div>
        <Lcd
          screen={screen}
          rows={rows}
          index={index}
          state={player.state}
          favorite={player.state.station ? player.isFavorite(player.state.station.id) : false}
          volumeToast={volumeToast}
          clickOn={clickOn}
          onPick={(row) => {
            if (row.type === 'station') playStation(row.station, queueFor(screen, row.station, kr, player.favorites, player.recent))
            else runAction(row.id)
          }}
          onQuery={(q) => {
            if (screen.kind === 'search') patch({ ...screen, q })
          }}
          onMode={(mode) => {
            blip()
            if (screen.kind === 'search') patch({ ...screen, mode })
          }}
          onFavorite={() => {
            blip()
            if (player.state.station) player.toggleFavorite(player.state.station)
          }}
          onStations={() => {
            blip()
            setStack([{ kind: 'stations', index: 0 }])
          }}
          onMirror={() => {
            blip()
            player.nextMirror()
          }}
          onEqAuto={() => {
            blip()
            player.setEqAuto()
          }}
          onEqManual={(preset) => {
            blip()
            player.setEqManual(preset)
          }}
          readEqBands={() => player.readEqBands()}
        />
        <Wheel
          playing={playing}
          onMenu={onMenu}
          onPrev={() => {
            blip()
            player.skip(-1)
          }}
          onNext={() => {
            blip()
            player.skip(1)
          }}
          onPlay={() => {
            blip()
            player.toggle()
          }}
          onSelect={activate}
          onStep={step}
          onVolume={changeVolume}
        />
      </div>
    </div>
  )
}

function buildRows(
  screen: Screen,
  kr: Station[],
  krLoading: boolean,
  krError: string | null,
  krMore: boolean,
  favorites: Station[],
  recent: Station[],
  sleepRemainingMs: number | null,
  clickOn: boolean,
): Row[] {
  if (screen.kind === 'now') return []
  if (screen.kind === 'menu') {
    return [
      { type: 'action', id: 'now', label: '지금 듣는 방송' },
      { type: 'action', id: 'stations', label: '국내 방송' },
      { type: 'action', id: 'search', label: '방송 검색' },
      { type: 'action', id: 'favorites', label: '즐겨찾기' },
      { type: 'action', id: 'recent', label: '최근 재생' },
      { type: 'action', id: 'sleep', label: '취침 예약' },
      { type: 'action', id: 'settings', label: '설정' },
    ]
  }
  if (screen.kind === 'stations') {
    const rows: Row[] = [{ type: 'head', label: '국내 방송' }]
    let group = ''
    for (const station of CURATED) {
      if (station.group && station.group !== group) {
        group = station.group
        rows.push({ type: 'head', label: group })
      }
      rows.push({ type: 'station', station })
    }
    rows.push({ type: 'head', label: '라디오 브라우저' })
    if (krLoading && kr.length === 0) rows.push({ type: 'note', label: '국내 방송을 불러오는 중…' })
    if (krError) {
      rows.push({ type: 'note', label: krError })
      rows.push({ type: 'action', id: 'retry-kr', label: '다시 불러오기' })
    }
    for (const station of kr) rows.push({ type: 'station', station })
    if (krMore) rows.push({ type: 'action', id: 'more-kr', label: '더 보기' })
    return rows
  }
  if (screen.kind === 'search') {
    const rows: Row[] = [{ type: 'action', id: 'run-search', label: screen.loading ? '검색 중…' : '검색 실행' }]
    if (screen.error) rows.push({ type: 'note', label: screen.error })
    if (screen.searched && !screen.loading && !screen.error && screen.results.length === 0) {
      rows.push({ type: 'note', label: '검색 결과가 없어요.' })
    }
    for (const station of screen.results) rows.push({ type: 'station', station })
    return rows
  }
  if (screen.kind === 'favorites') {
    if (!favorites.length) return [{ type: 'note', label: '저장된 방송이 없어요. 재생 화면의 ♡로 담아 두세요.' }]
    return favorites.map((station) => ({ type: 'station', station }))
  }
  if (screen.kind === 'recent') {
    if (!recent.length) return [{ type: 'note', label: '아직 들은 방송이 없어요.' }]
    return recent.map((station) => ({ type: 'station', station }))
  }
  if (screen.kind === 'sleep') {
    const rows: Row[] = []
    if (sleepRemainingMs !== null) rows.push({ type: 'note', label: '예약이 켜져 있어요. 끄기를 누르면 취소됩니다.' })
    rows.push(
      { type: 'action', id: 'sleep-0', label: '끄기' },
      { type: 'action', id: 'sleep-15', label: '15분' },
      { type: 'action', id: 'sleep-30', label: '30분' },
      { type: 'action', id: 'sleep-60', label: '60분' },
      { type: 'action', id: 'sleep-90', label: '90분' },
    )
    return rows
  }
  return [
    { type: 'action', id: 'click', label: `버튼음    ${clickOn ? '켜짐' : '꺼짐'}` },
    { type: 'note', label: '브라우저 메뉴에서 홈 화면에 추가하면 앱처럼 쓸 수 있어요. 잠금 화면에서 재생과 멈춤이 됩니다.' },
    { type: 'note', label: 'KBS·MBC·SBS는 재생할 때마다 방송사에서 새 주소를 받습니다. 끊기면 다음 주소로 다시 연결합니다.' },
  ]
}

function queueFor(screen: Screen, station: Station, kr: Station[], favorites: Station[], recent: Station[]): Station[] {
  if (screen.kind === 'stations') {
    if (CURATED.some((item) => item.id === station.id)) return CURATED
    return kr
  }
  if (screen.kind === 'search') return screen.results
  if (screen.kind === 'favorites') return favorites
  if (screen.kind === 'recent') return recent
  return [station]
}
