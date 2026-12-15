import { useEffect, useRef, useState } from 'react'
import type { Station } from '../../shared/types.ts'
import { freqLabel } from '../../shared/stations.ts'
import { formatRemain } from '../../shared/media.ts'
import type { PlayerSnapshot } from '../player/engine.ts'
import type { Row, Screen, SearchMode } from './types.ts'

type Props = {
  screen: Screen
  rows: Row[]
  index: number
  state: PlayerSnapshot
  favorite: boolean
  volumeToast: number | null
  clickOn: boolean
  onPick: (row: Extract<Row, { type: 'station' | 'action' }>) => void
  onQuery: (value: string) => void
  onMode: (mode: SearchMode) => void
  onFavorite: () => void
  onStations: () => void
  onMirror: () => void
  onEqAuto: () => void
  onEqManual: (preset: 'music' | 'talk' | 'off') => void
  readEqBands: () => number[]
}

const STATUS: Record<PlayerSnapshot['status'], string> = {
  idle: '대기',
  resolving: '주소 받는 중…',
  buffering: '주파수 맞추는 중…',
  playing: '재생 중',
  paused: '일시정지',
  error: '신호 없음',
}

export function Lcd(props: Props) {
  const [clock, setClock] = useState(() => formatClock(new Date()))
  useEffect(() => {
    const id = setInterval(() => setClock(formatClock(new Date())), 15_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    document.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' })
  }, [props.index, props.screen.kind, props.rows.length])

  return (
    <div className="bezel">
      <div className="lcd">
        <div className="lcd-scan" />
        <div className="lcd-body">
          <header className="lcd-head">
            <span>포켓FM</span>
            <span className="lcd-icons">
              {props.state.sleepRemainingMs !== null && <span>Zz {formatRemain(props.state.sleepRemainingMs)}</span>}
              <Signal on={props.state.status === 'playing'} />
              <Battery />
              <time>{clock}</time>
            </span>
          </header>
          {props.screen.kind === 'now' ? (
            <NowPlaying
              state={props.state}
              favorite={props.favorite}
              onFavorite={props.onFavorite}
              onStations={props.onStations}
              onMirror={props.onMirror}
              onEqAuto={props.onEqAuto}
              onEqManual={props.onEqManual}
              readEqBands={props.readEqBands}
            />
          ) : (
            <ListScreen {...props} />
          )}
          {props.volumeToast !== null && (
            <div className="volume-toast" role="status">
              볼륨 {volumeBars(props.volumeToast)} {Math.round(props.volumeToast * 100)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ListScreen({ screen, rows, index, clickOn, onPick, onQuery, onMode }: Props) {
  let cursor = -1
  return (
    <div className="lcd-scroll">
      {screen.kind === 'search' && (
        <div className="search-box">
          <div className="modes">
            <ModeChip active={screen.mode === 'name'} onClick={() => onMode('name')}>
              이름
            </ModeChip>
            <ModeChip active={screen.mode === 'tag'} onClick={() => onMode('tag')}>
              장르
            </ModeChip>
            <ModeChip active={screen.mode === 'country'} onClick={() => onMode('country')}>
              국가
            </ModeChip>
          </div>
          <input
            value={screen.q}
            placeholder={placeholder(screen.mode)}
            aria-label="검색어"
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                const action = rows.find((row) => row.type === 'action' && row.id === 'run-search')
                if (action && action.type === 'action') onPick(action)
              }
            }}
          />
        </div>
      )}
      {screen.kind === 'settings' && (
        <p className="note">버튼음은 {clickOn ? '켜져' : '꺼져'} 있어요. 기본값은 꺼짐입니다.</p>
      )}
      {rows.map((row, i) => {
        if (row.type === 'head') return <div key={`h-${row.label}-${i}`} className="head">{row.label}</div>
        if (row.type === 'note') return <p key={`n-${i}`} className="note">{row.label}</p>
        cursor += 1
        const on = cursor === index
        if (row.type === 'station') {
          return (
            <button key={row.station.id} type="button" className={on ? 'row on' : 'row'} onClick={() => onPick(row)}>
              <span className="nm">{row.station.name}</span>
              <span className="dim">{freqLabel(row.station.freq) || row.station.city}</span>
            </button>
          )
        }
        return (
          <button key={row.id} type="button" className={on ? 'row on' : 'row'} onClick={() => onPick(row)}>
            <span className="nm">{row.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function ModeChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={active ? 'chip on' : 'chip'} onClick={onClick}>
      {children}
    </button>
  )
}

function NowPlaying({
  state,
  favorite,
  onFavorite,
  onStations,
  onMirror,
  onEqAuto,
  onEqManual,
  readEqBands,
}: {
  state: PlayerSnapshot
  favorite: boolean
  onFavorite: () => void
  onStations: () => void
  onMirror: () => void
  onEqAuto: () => void
  onEqManual: (preset: 'music' | 'talk' | 'off') => void
  readEqBands: () => number[]
}) {
  const station = state.station
  const eq = state.eq
  const live = state.status === 'playing' || state.status === 'buffering'
  const modeText = !eq.supported ? '' : eq.mode === 'talk' ? '토크' : eq.mode === 'music' ? '음악' : eq.control === 'off' ? '끄기' : ''
  const showMode = Boolean(modeText) && (live || eq.control !== 'auto')
  return (
    <div className="now">
      {station ? <Badge station={station} /> : <div className="badge">FM</div>}
      <Marquee text={station ? station.name : '방송을 고르세요'} />
      <p className="freq">{station ? [freqLabel(station.freq), station.city].filter(Boolean).join('  ') : '메뉴 · 국내 방송'}</p>
      <p className={state.status === 'error' ? 'status err' : 'status'}>
        {state.status === 'error' ? state.error || STATUS.error : state.sleepNote || STATUS[state.status]}
      </p>
      <div className="eq-line">
        <span className="eq-mode" data-eq-mode={showMode ? eq.mode : ''} aria-live="polite">
          {showMode ? modeText : ''}
        </span>
        <EqBars read={readEqBands} />
      </div>
      <div className="eq-keys">
        <button type="button" className={eq.supported && eq.control === 'auto' ? 'on' : ''} disabled={!eq.supported} onClick={onEqAuto}>자동</button>
        <button type="button" className={eq.supported && eq.control === 'music' ? 'on' : ''} disabled={!eq.supported} onClick={() => onEqManual('music')}>음악</button>
        <button type="button" className={eq.supported && eq.control === 'talk' ? 'on' : ''} disabled={!eq.supported} onClick={() => onEqManual('talk')}>토크</button>
        <button type="button" className={eq.supported && eq.control === 'off' ? 'on' : ''} disabled={!eq.supported} onClick={() => onEqManual('off')}>끄기</button>
      </div>
      {eq.notice && <p className="note eq-note" data-eq-notice={eq.notice}>{eq.notice}</p>}
      {state.mirrorCount > 1 && station && (
        <p className="dim center">주소 {state.mirrorIndex + 1}/{state.mirrorCount}</p>
      )}
      <div className="soft">
        <button type="button" onClick={onFavorite} disabled={!station}>
          {favorite ? '♥ 해제' : '♡ 담기'}
        </button>
        <button type="button" onClick={onStations}>
          방송
        </button>
        <button type="button" onClick={onMirror} disabled={!station}>
          다음 주소
        </button>
      </div>
      {state.status === 'error' && (
        <p className="note">재생을 다시 누르면 주소를 새로 받습니다.</p>
      )}
    </div>
  )
}

function EqBars({ read }: { read: () => number[] }) {
  const ref = useRef<HTMLSpanElement>(null)
  const readRef = useRef(read)
  readRef.current = read
  useEffect(() => {
    let frame = 0
    const tick = () => {
      const el = ref.current
      if (el) {
        const bands = readRef.current()
        const kids = el.children
        for (let i = 0; i < kids.length; i++) kids[i].className = 'b' + (bands[i] ?? 0)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <span className="eq-bars" ref={ref} aria-hidden="true">
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
      <i className="b0" />
    </span>
  )
}

function Marquee({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [scroll, setScroll] = useState(false)
  useEffect(() => {
    setScroll(false)
  }, [text])
  useEffect(() => {
    if (scroll) return
    const el = ref.current
    if (!el) return
    setScroll(el.scrollWidth > el.clientWidth + 8)
  }, [text, scroll])
  return (
    <div className="marquee" aria-live="polite">
      {scroll ? (
        <div className="marquee-track">
          <span>{text}</span>
          <span aria-hidden="true">{text}</span>
        </div>
      ) : (
        <span ref={ref} className="marquee-still">{text}</span>
      )}
    </div>
  )
}

function Badge({ station }: { station: Station }) {
  const [broken, setBroken] = useState(false)
  if (station.favicon && !broken) {
    return <img className="badge-img" src={station.favicon} alt="" onError={() => setBroken(true)} />
  }
  return <div className="badge">{mark(station.name)}</div>
}

function mark(name: string): string {
  const known = ['KBS', 'MBC', 'SBS', 'EBS', 'CBS', 'TBS', 'TBN', 'YTN']
  const hit = known.find((brand) => name.toUpperCase().startsWith(brand))
  if (hit) return hit
  return name.replace(/\s/g, '').slice(0, 2)
}

function Signal({ on }: { on: boolean }) {
  return (
    <span className={on ? 'sig on' : 'sig'} aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  )
}

function Battery() {
  return (
    <span className="bat" aria-hidden="true">
      <span />
    </span>
  )
}

function volumeBars(volume: number): string {
  const n = Math.round(volume * 8)
  return `${'▮'.repeat(n)}${'▯'.repeat(8 - n)}`
}

function placeholder(mode: SearchMode): string {
  if (mode === 'tag') return 'jazz, pop, news'
  if (mode === 'country') return '한국, JP, US'
  return '방송 이름'
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
}
