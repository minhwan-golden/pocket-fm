import { useState } from 'react'
import { CURATED, freqLabel } from '../../shared/stations.ts'
import { formatRemain } from '../../shared/media.ts'
import type { Station } from '../../shared/types.ts'
import { IOS_SHEET, PRESET_GAINS, PRESET_LABEL, isIosDevice, presetFor } from '../audio/autoEq/index.ts'
import type { PlayerSnapshot } from '../player/engine.ts'
import { usePlayer } from '../player/PlayerProvider.tsx'
import { loadSafariDismissed, saveSafariDismissed } from '../storage.ts'
import type { Screen, SearchMode } from './types.ts'
import { Dial } from './Dial.tsx'
import { Icon } from './icons.tsx'

const STATUS: Record<PlayerSnapshot['status'], string> = {
  idle: '대기',
  resolving: '주소 받는 중…',
  buffering: '주파수 맞추는 중…',
  playing: '재생 중',
  paused: '일시정지',
  error: '신호 없음',
}

const GROUPS = ['전체', 'KBS', 'MBC', 'SBS', 'EBS', 'CBS', 'TBS'] as const

type Props = {
  screen: Screen
  cursorId: string | null
  kr: Station[]
  krLoading: boolean
  krError: string | null
  krMore: boolean
  clickOn: boolean
  onStations: () => void
  onSearch: () => void
  onFavorites: () => void
  onMenu: () => void
  onRecent: () => void
  onSleep: () => void
  onSettings: () => void
  onNow: () => void
  onToggleClick: () => void
  onRetryKr: () => void
  onMoreKr: () => void
  onQuery: (value: string) => void
  onMode: (mode: SearchMode) => void
  onRunSearch: () => void
  onPlay: (station: Station, queue: Station[]) => void
}

export function Y2k(props: Props) {
  const player = usePlayer()
  const [group, setGroup] = useState<(typeof GROUPS)[number] | '즐겨찾기'>('전체')
  const [eqSheet, setEqSheet] = useState(false)
  const [iosSheet, setIosSheet] = useState(false)
  const [banner, setBanner] = useState(() => isIosDevice() && !loadSafariDismissed())
  const [copied, setCopied] = useState(false)
  const ios = isIosDevice()
  const station = player.state.station
  const now = props.screen.kind === 'now'
  const tab = props.screen.kind === 'search' ? 'search' : props.screen.kind === 'favorites' ? 'favorites' : props.screen.kind === 'menu' || props.screen.kind === 'recent' || props.screen.kind === 'sleep' || props.screen.kind === 'settings' ? 'more' : 'stations'

  function copyOrigin() {
    const text = location.origin
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    }).catch(() => setCopied(false))
  }

  function dismissForever() {
    saveSafariDismissed()
    setBanner(false)
    setIosSheet(false)
  }

  return (
    <div className="pf-root">
      <aside className="pf-side desk-only">
        <div className="pf-wordmark">POCKET<b>FM</b></div>
        <Nav on={tab === 'stations'} onClick={props.onStations} icon="radio" label="방송" />
        <Nav on={tab === 'search'} onClick={props.onSearch} icon="search" label="검색" />
        <Nav on={tab === 'favorites'} onClick={props.onFavorites} icon="heart" label="즐겨찾기" />
        <Nav on={props.screen.kind === 'recent'} onClick={props.onRecent} icon="clock" label="최근 재생" />
        <Nav on={props.screen.kind === 'sleep'} onClick={props.onSleep} icon="moon" label="취침 예약" />
        <Nav on={props.screen.kind === 'settings'} onClick={props.onSettings} icon="settings" label="설정" />
      </aside>
      <div className="pf-app">
        <svg className="pf-spark spark-a" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.7 5.6 2.9 8.3 8.5 9-5.6.7-7.8 3.4-8.5 9-.7-5.6-2.9-8.3-8.5-9 5.6-.7 7.8-3.4 8.5-9z" fill="currentColor" stroke="none" /></svg>
        <div className="only-mobile">
          {now && (
            <Player
              ios={ios}
              banner={banner}
              onCloseBanner={() => setBanner(false)}
              onDetails={() => setIosSheet(true)}
              onDismiss={dismissForever}
              copied={copied}
              onCopy={copyOrigin}
              onList={props.onStations}
              onSleep={props.onSleep}
              onEq={() => setEqSheet(true)}
            />
          )}
        </div>
        <div className={now ? 'hide-mobile' : undefined}>
          <Browse {...props} screen={now ? { kind: 'stations', index: 0 } : props.screen} group={group} setGroup={setGroup} tab={now ? 'stations' : tab} banner={banner && !now} ios={ios} onCloseBanner={() => setBanner(false)} onDetails={() => setIosSheet(true)} onDismiss={dismissForever} copied={copied} onCopy={copyOrigin} />
        </div>
        {!now && station && (
          <button type="button" className="pf-mini" onClick={props.onNow}>
            <Badge station={station} round />
            <span className="pf-body">
              <span className="pf-name">{station.name}</span>
              <span className="pf-sub">
                {player.state.status === 'playing' && <span className="pf-bars"><i /><i /><i /><i /></span>}
                {chipText(station)}
                {player.state.eq.supported && player.state.eq.control !== 'off' && <span className="pf-lcdchip is-pink">EQ</span>}
              </span>
            </span>
            <span className="pf-play is-sm" aria-hidden="true"><Icon name={player.state.status === 'playing' ? 'pause' : 'play'} /></span>
          </button>
        )}
        {!now && <Tabs tab={tab} onStations={props.onStations} onSearch={props.onSearch} onFavorites={props.onFavorites} onMenu={props.onMenu} />}
        <div className="pf-homebar" />
        {eqSheet && <EqSheet onClose={() => setEqSheet(false)} />}
        {iosSheet && <IosSheet copied={copied} onCopy={copyOrigin} onClose={() => setIosSheet(false)} onDismiss={dismissForever} />}
      </div>
      <aside className="pf-aside desk-only">
        <Player ios={ios} banner={false} onCloseBanner={() => undefined} onDetails={() => setIosSheet(true)} onDismiss={dismissForever} copied={copied} onCopy={copyOrigin} onList={props.onStations} onSleep={props.onSleep} onEq={() => setEqSheet(true)} />
      </aside>
    </div>
  )
}

function Nav({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: 'radio' | 'search' | 'heart' | 'clock' | 'moon' | 'settings'; label: string }) {
  return (
    <button type="button" className={on ? 'pf-nav is-on' : 'pf-nav'} onClick={onClick}>
      <Icon name={icon} />
      {label}
    </button>
  )
}

function Tabs({ tab, onStations, onSearch, onFavorites, onMenu }: { tab: string; onStations: () => void; onSearch: () => void; onFavorites: () => void; onMenu: () => void }) {
  return (
    <nav className="pf-tabbar">
      <Tab on={tab === 'stations'} onClick={onStations} icon="radio" label="방송" />
      <Tab on={tab === 'search'} onClick={onSearch} icon="search" label="검색" />
      <Tab on={tab === 'favorites'} onClick={onFavorites} icon="heart" label="즐겨찾기" />
      <Tab on={tab === 'more'} onClick={onMenu} icon="grid" label="더보기" />
    </nav>
  )
}

function Tab({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: 'radio' | 'search' | 'heart' | 'grid'; label: string }) {
  return (
    <button type="button" className={on ? 'pf-tab is-on' : 'pf-tab'} onClick={onClick}>
      <span className="pf-ico"><Icon name={icon} /></span>
      {label}
    </button>
  )
}

function Banner({ onClose, onDetails, onDismiss, copied, onCopy }: { onClose: () => void; onDetails: () => void; onDismiss: () => void; copied: boolean; onCopy: () => void }) {
  return (
    <div className="pf-notice" data-eq-notice="ios">
      <div className="pf-ico"><Icon name="compass" /></div>
      <div>
        <b>아이폰·아이패드에서는 EQ를 쓸 수 없어요</b>
        <p>방송은 그대로 들을 수 있어요.</p>
        <div className="pf-acts">
          <button type="button" className="pf-jelly is-sm is-pink" onClick={onCopy}><Icon name="copy" />{copied ? '복사했어요' : '주소 복사'}</button>
          <button type="button" className="pf-link" onClick={onDetails}>자세히</button>
          <button type="button" className="pf-link" onClick={onDismiss}>다시 보지 않기</button>
        </div>
      </div>
      <button type="button" className="pf-x" aria-label="닫기" onClick={onClose}><Icon name="close" /></button>
    </div>
  )
}

function Browse(props: Props & { group: (typeof GROUPS)[number] | '즐겨찾기'; setGroup: (group: (typeof GROUPS)[number] | '즐겨찾기') => void; tab: string; banner: boolean; ios: boolean; onCloseBanner: () => void; onDetails: () => void; onDismiss: () => void; copied: boolean; onCopy: () => void }) {
  const player = usePlayer()
  return (
    <div className="pf-screen">
      <div className="pf-appbar">
        <div className="pf-wordmark">POCKET<b>FM</b></div>
        <div className="pf-actions">
          <button type="button" className="pf-jelly is-circle is-sm" aria-label="취침 예약" onClick={props.onSleep}><Icon name="moon" /></button>
          <button type="button" className="pf-jelly is-circle is-sm" aria-label="설정" onClick={props.onSettings}><Icon name="settings" /></button>
        </div>
      </div>
      {props.banner && props.ios && <Banner onClose={props.onCloseBanner} onDetails={props.onDetails} onDismiss={props.onDismiss} copied={props.copied} onCopy={props.onCopy} />}
      {props.screen.kind === 'search' ? (
        <SearchBox screen={props.screen} onQuery={props.onQuery} onMode={props.onMode} onRunSearch={props.onRunSearch} />
      ) : (
        <button type="button" className="pf-search pf-glass" onClick={props.onSearch}>
          <Icon name="search" />
          <span>방송 이름, 장르, 국가 검색</span>
        </button>
      )}
      {props.tab === 'stations' && (
        <div className="pf-chips">
          <button type="button" className={props.group === '즐겨찾기' ? 'pf-chip is-on' : 'pf-chip'} onClick={() => props.setGroup('즐겨찾기')}><Icon name="heart" />즐겨찾기</button>
          {GROUPS.map((name) => (
            <button type="button" key={name} className={props.group === name ? 'pf-chip is-on' : 'pf-chip'} onClick={() => props.setGroup(name)}>{name}</button>
          ))}
        </div>
      )}
      <div className="pf-scroll">
        {props.screen.kind === 'favorites' && <FavoriteList empty="저장된 방송이 없어요." stations={player.favorites} current={player.state.station?.id} cursorId={props.cursorId} onPlay={(station) => props.onPlay(station, player.favorites)} onFav={player.toggleFavorite} />}
        {props.screen.kind === 'recent' && <FavoriteList empty="아직 들은 방송이 없어요." stations={player.recent} current={player.state.station?.id} cursorId={props.cursorId} onPlay={(station) => props.onPlay(station, player.recent)} onFav={player.toggleFavorite} />}
        {props.screen.kind === 'sleep' && <SleepPanel />}
        {props.screen.kind === 'settings' && <Settings clickOn={props.clickOn} onToggle={props.onToggleClick} />}
        {props.screen.kind === 'menu' && <More onRecent={props.onRecent} onSleep={props.onSleep} onSettings={props.onSettings} />}
        {props.screen.kind === 'search' && <SearchResults screen={props.screen} cursorId={props.cursorId} onPlay={props.onPlay} />}
        {props.screen.kind === 'stations' && (
          <StationBrowser group={props.group} kr={props.kr} krLoading={props.krLoading} krError={props.krError} krMore={props.krMore} cursorId={props.cursorId} onPlay={props.onPlay} onMore={props.onMoreKr} onRetry={props.onRetryKr} />
        )}
      </div>
    </div>
  )
}

function StationBrowser({ group, kr, krLoading, krError, krMore, cursorId, onPlay, onMore, onRetry }: { group: (typeof GROUPS)[number] | '즐겨찾기'; kr: Station[]; krLoading: boolean; krError: string | null; krMore: boolean; cursorId: string | null; onPlay: Props['onPlay']; onMore: () => void; onRetry: () => void }) {
  const player = usePlayer()
  const favIds = new Set(player.favorites.map((item) => item.id))
  if (group === '즐겨찾기') {
    return <FavoriteList empty="저장된 방송이 없어요. 하트를 눌러 담아 두세요." stations={player.favorites} current={player.state.station?.id} cursorId={cursorId} onPlay={(station) => onPlay(station, player.favorites)} onFav={player.toggleFavorite} />
  }
  const curated = CURATED.filter((station) => group === '전체' || station.group === group)
  let last = ''
  return (
    <>
      {player.recent.length > 0 && group === '전체' && (
        <>
          <div className="pf-sechead">최근 들은 방송</div>
          <div className="pf-recent">
            {player.recent.slice(0, 6).map((station) => (
              <button type="button" key={station.id} className="pf-recent-card pf-glass" onClick={() => onPlay(station, player.recent)}>
                <Badge station={station} />
                <span><b>{short(station.name)}</b><small>{chipText(station)}</small></span>
              </button>
            ))}
          </div>
        </>
      )}
      {curated.map((station) => {
        const head = station.group !== last ? station.group : ''
        last = station.group || last
        return (
          <div key={station.id}>
            {head && <div className="pf-sechead">{head}</div>}
            <StationCard station={station} playing={player.state.station?.id === station.id && player.state.status === 'playing'} fav={favIds.has(station.id)} cursor={cursorId === station.id} onPlay={() => onPlay(station, CURATED)} onFav={() => player.toggleFavorite(station)} />
          </div>
        )
      })}
      {group === '전체' && (
        <>
          <div className="pf-sechead">라디오 브라우저</div>
          {krLoading && kr.length === 0 && <Skeleton />}
          {krError && (
            <div className="pf-state">
              <h3>목록을 불러오지 못했어요</h3>
              <p>{krError}</p>
              <button type="button" className="pf-jelly is-pink" onClick={onRetry}>다시 불러오기</button>
            </div>
          )}
          {kr.map((station) => (
            <StationCard key={station.id} station={station} playing={player.state.station?.id === station.id && player.state.status === 'playing'} fav={favIds.has(station.id)} cursor={cursorId === station.id} onPlay={() => onPlay(station, kr)} onFav={() => player.toggleFavorite(station)} />
          ))}
          {krMore && <button type="button" className="pf-jelly" onClick={onMore}>더 보기</button>}
        </>
      )}
    </>
  )
}

function StationCard({ station, playing, fav, cursor, onPlay, onFav }: { station: Station; playing: boolean; fav: boolean; cursor: boolean; onPlay: () => void; onFav: () => void }) {
  return (
    <div className={playing ? 'pf-station pf-glass is-playing' : cursor ? 'pf-station pf-glass is-cursor' : 'pf-station pf-glass'}>
      <Badge station={station} />
      <div className="pf-body">
        <span className="pf-name">{station.name}</span>
        <div className="pf-meta">
          <span className="pf-lcdchip">{chipText(station)}</span>
          <span>{station.city}</span>
          {playing && <span className="pf-bars"><i /><i /><i /><i /></span>}
        </div>
      </div>
      <button type="button" className={fav ? 'pf-fav is-on' : 'pf-fav'} aria-label={fav ? '즐겨찾기 해제' : '즐겨찾기'} onClick={onFav}><Icon name="heart" /></button>
      <button type="button" className={playing ? 'pf-jelly is-circle pf-go is-pink' : 'pf-jelly is-circle pf-go'} aria-label={`${playing ? '일시정지' : '재생'} ${station.name}`} onClick={onPlay}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
    </div>
  )
}

function FavoriteList({ empty, stations, current, cursorId, onPlay, onFav }: { empty: string; stations: Station[]; current?: string; cursorId: string | null; onPlay: (station: Station) => void; onFav: (station: Station) => void }) {
  const player = usePlayer()
  if (!stations.length) {
    return (
      <div className="pf-state">
        <h3>{empty}</h3>
        <p>목록에서 하트를 누르면 여기에 모여요.</p>
      </div>
    )
  }
  return (
    <>
      {stations.map((station) => (
        <StationCard key={station.id} station={station} playing={current === station.id && player.state.status === 'playing'} fav={player.favorites.some((item) => item.id === station.id)} cursor={cursorId === station.id} onPlay={() => onPlay(station)} onFav={() => onFav(station)} />
      ))}
    </>
  )
}

function SearchBox({ screen, onQuery, onMode, onRunSearch }: { screen: Extract<Screen, { kind: 'search' }>; onQuery: (value: string) => void; onMode: (mode: SearchMode) => void; onRunSearch: () => void }) {
  return (
    <>
      <form className="pf-search pf-glass" onSubmit={(event) => { event.preventDefault(); onRunSearch() }}>
        <Icon name="search" />
        <input value={screen.q} placeholder="방송 이름, 장르, 국가 검색" aria-label="검색어" onChange={(event) => onQuery(event.target.value)} />
        <button type="submit" className="pf-jelly is-circle is-pink" aria-label="검색">{screen.loading ? '…' : '검색'}</button>
      </form>
      <div className="pf-chips">
        <button type="button" className={screen.mode === 'name' ? 'pf-chip is-on' : 'pf-chip'} onClick={() => onMode('name')}>이름</button>
        <button type="button" className={screen.mode === 'tag' ? 'pf-chip is-on' : 'pf-chip'} onClick={() => onMode('tag')}>장르</button>
        <button type="button" className={screen.mode === 'country' ? 'pf-chip is-on' : 'pf-chip'} onClick={() => onMode('country')}>국가</button>
      </div>
    </>
  )
}

function SearchResults({ screen, cursorId, onPlay }: { screen: Extract<Screen, { kind: 'search' }>; cursorId: string | null; onPlay: Props['onPlay'] }) {
  const player = usePlayer()
  if (screen.error) return <div className="pf-state"><h3>검색에 실패했어요</h3><p>{screen.error}</p></div>
  if (screen.searched && !screen.loading && screen.results.length === 0) return <div className="pf-state"><h3>검색 결과가 없어요</h3></div>
  return (
    <>
      {screen.results.map((station) => (
        <StationCard key={station.id} station={station} playing={player.state.station?.id === station.id && player.state.status === 'playing'} fav={player.favorites.some((item) => item.id === station.id)} cursor={cursorId === station.id} onPlay={() => onPlay(station, screen.results)} onFav={() => player.toggleFavorite(station)} />
      ))}
    </>
  )
}

function More({ onRecent, onSleep, onSettings }: { onRecent: () => void; onSleep: () => void; onSettings: () => void }) {
  return (
    <div className="pf-state">
      <h3>더보기</h3>
      <button type="button" className="pf-jelly" onClick={onRecent}><Icon name="clock" />최근 재생</button>
      <button type="button" className="pf-jelly" onClick={onSleep}><Icon name="moon" />취침 예약</button>
      <button type="button" className="pf-jelly" onClick={onSettings}><Icon name="settings" />설정</button>
    </div>
  )
}

function SleepPanel() {
  const player = usePlayer()
  return (
    <div className="pf-state">
      <h3>취침 예약</h3>
      {player.state.sleepRemainingMs !== null && <p>Zz {formatRemain(player.state.sleepRemainingMs)}</p>}
      <div className="pf-chips">
        <button type="button" className="pf-chip" onClick={() => player.clearSleep()}>끄기</button>
        {[15, 30, 60, 90].map((minutes) => (
          <button type="button" key={minutes} className="pf-chip" onClick={() => player.startSleep(minutes)}>{minutes}분</button>
        ))}
      </div>
    </div>
  )
}

function Settings({ clickOn, onToggle }: { clickOn: boolean; onToggle: () => void }) {
  return (
    <div className="pf-state">
      <h3>설정</h3>
      <button type="button" className="pf-jelly" onClick={onToggle}>버튼음 {clickOn ? '켜짐' : '꺼짐'}</button>
      <p>홈 화면에 추가하면 앱처럼 켜져요. 잠금 화면에서 재생과 멈춤이 됩니다.</p>
    </div>
  )
}

function Skeleton() {
  return (
    <>
      {[0, 1, 2].map((item) => (
        <div key={item} className="pf-station pf-glass pf-skel"><div className="pf-sk" /></div>
      ))}
    </>
  )
}

function Player({ ios, banner, onCloseBanner, onDetails, onDismiss, copied, onCopy, onList, onSleep, onEq }: { ios: boolean; banner: boolean; onCloseBanner: () => void; onDetails: () => void; onDismiss: () => void; copied: boolean; onCopy: () => void; onList: () => void; onSleep: () => void; onEq: () => void }) {
  const player = usePlayer()
  const station = player.state.station
  const playing = player.state.status === 'playing' || player.state.status === 'buffering' || player.state.status === 'resolving'
  const eq = describeEq(player.state, ios)
  const step = Math.round(player.state.volume * 20)
  const mhz = numericFreq(station?.freq)
  return (
    <div className="pf-screen is-player">
      <div className="pf-ptop">
        <button type="button" className="pf-jelly is-circle is-sm" aria-label="접기" onClick={onList}><Icon name="chevron" /></button>
        <div className="pf-cap">지금 듣는 중{player.state.status === 'playing' && <span className="pf-onair">ON AIR</span>}</div>
        <button type="button" className="pf-jelly is-sm" aria-label="취침 예약" onClick={onSleep}>
          <Icon name="moon" />
          {player.state.sleepRemainingMs !== null ? formatRemain(player.state.sleepRemainingMs) : '취침'}
        </button>
      </div>
      {banner && ios && <Banner onClose={onCloseBanner} onDetails={onDetails} onDismiss={onDismiss} copied={copied} onCopy={onCopy} />}
      <Dial id="dial-m" mhz={mhz} hue={hueClass(station)} mark={station ? mark(station.name) : 'FM'} />
      <div className="pf-lcd pf-player-lcd">
        <div className="pf-l1">{station ? station.name : '방송을 고르세요'}</div>
        <div className="pf-l2">
          <span>{station ? [freqLabel(station.freq) || station.freq, station.city].filter(Boolean).join(' ') : '포켓FM'}</span>
          <span className={player.state.status === 'playing' ? 'pf-sig' : 'pf-sig'}><i /><i /><i /><i /></span>
        </div>
        <div className="pf-l3">
          <span data-eq-mode={eq.mode}>{player.state.status === 'error' ? player.state.error || STATUS.error : player.state.sleepNote || STATUS[player.state.status]}</span>
          <span>{eq.lcd}{player.state.mirrorCount > 1 ? ` · 주소 ${player.state.mirrorIndex + 1}/${player.state.mirrorCount}` : ''}</span>
        </div>
      </div>
      <div className="pf-controls">
        <button type="button" className={station && player.isFavorite(station.id) ? 'pf-jelly is-circle is-side is-pink' : 'pf-jelly is-circle is-side'} aria-label="즐겨찾기" disabled={!station} onClick={() => station && player.toggleFavorite(station)}><Icon name="heart" /></button>
        <button type="button" className="pf-jelly is-circle is-ctrl" aria-label="이전 방송" onClick={() => player.skip(-1)}><Icon name="prev" /></button>
        <button type="button" className="pf-play" aria-label={playing ? '일시정지' : '재생'} onClick={() => player.toggle()}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button type="button" className="pf-jelly is-circle is-ctrl" aria-label="다음 방송" onClick={() => player.skip(1)}><Icon name="next" /></button>
        <button type="button" className="pf-jelly is-circle is-side" aria-label="방송 목록" onClick={onList}><Icon name="list" /></button>
      </div>
      {ios ? (
        <p className="pf-volnote">볼륨은 기기 버튼으로 조절해 주세요.</p>
      ) : (
        <div className={`pf-vol v${step}`}>
          <Icon name="vol" />
          <div className="pf-slider">
            <i />
            <b />
            <input className="pf-range" type="range" min={0} max={100} aria-label="볼륨" value={Math.round(player.state.volume * 100)} onChange={(event) => player.setVolume(Number(event.target.value) / 100)} />
          </div>
          <Icon name="vol2" />
          <span className="pf-lcdchip">{Math.round(player.state.volume * 100)}</span>
        </div>
      )}
      <button type="button" className={eq.box} onClick={onEq} disabled={ios || eq.mode === 'unavailable'}>
        <span className="pf-viz">{eq.gains.map((gain, index) => <i key={index} className={gainClass(gain)} />)}</span>
        <span className="pf-txt">
          <b>자동 EQ <span className={eq.chipClass}>{eq.chip}</span></b>
          <span><span className="pf-lcdchip">{eq.preset}</span></span>
        </span>
        <span className={player.state.eq.control !== 'off' && player.state.eq.supported ? 'pf-toggle is-on' : 'pf-toggle'} />
      </button>
      <div className="pf-quick">
        <button type="button" className="pf-jelly" onClick={onSleep}><Icon name="moon" />취침 예약</button>
        <button type="button" className="pf-jelly" onClick={() => player.nextMirror()} disabled={!station}><Icon name="refresh" />다음 주소</button>
        <button type="button" className="pf-jelly" onClick={onList}><Icon name="list" />방송 목록</button>
      </div>
      {player.state.status === 'error' && <p className="pf-volnote">재생을 다시 누르면 주소를 새로 받습니다.</p>}
    </div>
  )
}

function EqSheet({ onClose }: { onClose: () => void }) {
  const player = usePlayer()
  const active = player.state.eq.preset
  const gains = PRESET_GAINS[active]
  const reason = [player.state.station?.genre && `장르 ${player.state.station.genre}`, player.state.station?.codec].filter(Boolean).join(' · ')
  return (
    <>
      <button type="button" className="pf-scrim" aria-label="닫기" onClick={onClose} />
      <div className="pf-sheet">
        <div className="pf-grab" />
        <div className="pf-row">
          <div>
            <h2>자동 EQ</h2>
            <p>방송에 맞는 음색을 알아서 골라요</p>
          </div>
          <button type="button" className={player.state.eq.control === 'off' ? 'pf-toggle' : 'pf-toggle is-on'} aria-label="자동 EQ" onClick={() => (player.state.eq.control === 'off' ? player.setEqAuto() : player.setEqManual('off'))} />
        </div>
        <div className="pf-lcd"><span>적용 중 ▸ {PRESET_LABEL[active]}</span><span>{reason}</span></div>
        <Curve gains={gains} />
        <div className="pf-presets">
          <Preset name="팝 부스트" on={active === 'music'} auto={player.state.eq.control === 'auto'} onClick={() => player.setEqManual('music')} />
          <Preset name="말소리 또렷" on={active === 'talk'} onClick={() => player.setEqManual('talk')} />
          <Preset name="클래식 와이드" on={active === 'classical'} onClick={() => player.setEqManual('classical')} />
          <Preset name="AM 보정" on={active === 'acoustic'} onClick={() => player.setEqManual('acoustic')} />
        </div>
        <p>자동 선택이 마음에 안 들면 다른 프리셋을 눌러 바꿀 수 있어요. 방송을 바꾸면 다시 자동으로 맞춰져요.</p>
        <button type="button" className="pf-jelly" onClick={onClose}>닫기</button>
      </div>
    </>
  )
}

function Preset({ name, on, auto, onClick }: { name: string; on: boolean; auto?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={on ? 'pf-preset is-on' : 'pf-preset'} onClick={onClick}>
      <span>{name}</span>
      {auto && on && <span className="pf-lcdchip">AUTO</span>}
    </button>
  )
}

function Curve({ gains }: { gains: [number, number, number, number, number] }) {
  const xs = [34, 101.5, 169, 236.5, 304]
  const ys = gains.map((gain) => 56 - gain * 9)
  const d = ys.map((y, i) => `${i === 0 ? 'M' : 'L'}${xs[i]},${y}`).join(' ')
  return (
    <div className="pf-curve pf-glass">
      <svg viewBox="0 0 338 132">
        <path d={`${d} L304,56 L34,56 Z`} fill="#F078BE" fillOpacity="0.25" />
        <path d={d} fill="none" stroke="#243A80" strokeWidth="5" strokeLinecap="round" />
        <path d={d} fill="none" stroke="#F078BE" strokeWidth="2.6" strokeLinecap="round" />
        {xs.map((x, i) => (
          <g key={x}>
            <circle cx={x} cy={ys[i]} r="6" fill="#fff" stroke="#243A80" strokeWidth="2" />
            <text x={x} y="126" textAnchor="middle" fontFamily="Galmuri11" fontSize="11" fill="#4A5F9A">{['60Hz', '250', '1k', '4k', '12k'][i]}</text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function IosSheet({ copied, onCopy, onClose, onDismiss }: { copied: boolean; onCopy: () => void; onClose: () => void; onDismiss: () => void }) {
  return (
    <>
      <button type="button" className="pf-scrim" aria-label="닫기" onClick={onClose} />
      <div className="pf-sheet">
        <div className="pf-grab" />
        <div className="pf-hero-ico"><Icon name="compass" /></div>
        <h2 className="pf-center">이 기기에서는 EQ를 꺼 두었어요</h2>
        <p className="pf-center">{IOS_SHEET}</p>
        <div className="pf-lcd pf-center">{location.host}</div>
        <div className="pf-actions">
          <button type="button" className="pf-jelly is-pink" onClick={onCopy}><Icon name="copy" />{copied ? '복사했어요' : '주소 복사하기'}</button>
          <button type="button" className="pf-jelly" onClick={onClose}>그래도 이 브라우저로 계속 볼게요</button>
        </div>
        <div className="pf-center"><button type="button" className="pf-link" onClick={onDismiss}>다시 보지 않기</button></div>
      </div>
    </>
  )
}

function Badge({ station, round }: { station: Station; round?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (station.favicon && !broken) {
    return <span className={round ? `pf-badge is-round ${hueClass(station)}` : `pf-badge ${hueClass(station)}`}><img src={station.favicon} alt="" onError={() => setBroken(true)} /></span>
  }
  return <span className={round ? `pf-badge is-round ${hueClass(station)}` : `pf-badge ${hueClass(station)}`}>{mark(station.name)}</span>
}

function describeEq(state: PlayerSnapshot, ios: boolean) {
  const eq = state.eq
  if (ios || !eq.supported) {
    return { mode: 'unsupported', lcd: 'EQ 미지원', chip: '미지원', chipClass: 'pf-lcdchip is-off', preset: 'EQ 미지원', gains: PRESET_GAINS.off, box: 'pf-eq pf-glass is-off is-bad' }
  }
  if (eq.fault === 'silence') {
    return { mode: 'unavailable', lcd: 'EQ 적용 불가', chip: '적용 불가', chipClass: 'pf-lcdchip is-off', preset: 'EQ 적용 불가', gains: PRESET_GAINS.off, box: 'pf-eq pf-glass is-off is-bad' }
  }
  if (eq.control === 'off') {
    return { mode: 'off', lcd: '원음', chip: '꺼짐', chipClass: 'pf-lcdchip is-off', preset: '원음 그대로', gains: PRESET_GAINS.off, box: 'pf-eq pf-glass is-off' }
  }
  const live = state.status === 'playing' || state.status === 'buffering' || state.status === 'resolving'
  if (!live) {
    return { mode: 'analyzing', lcd: '분석 중', chip: '분석 중', chipClass: 'pf-lcdchip', preset: '방송 분석 중…', gains: PRESET_GAINS.music, box: 'pf-eq pf-glass' }
  }
  const name = presetFor(eq.mode === 'off' ? 'music' : eq.mode, state.station?.genre)
  return {
    mode: eq.mode,
    lcd: eq.mode === 'talk' ? '토크' : '음악',
    chip: '켜짐',
    chipClass: 'pf-lcdchip is-pink',
    preset: PRESET_LABEL[name],
    gains: PRESET_GAINS[name],
    box: 'pf-eq pf-glass',
  }
}

function gainClass(db: number): string {
  return 'g' + Math.max(0, Math.min(8, Math.round((db + 8) / 2)))
}

function numericFreq(freq?: string): number | null {
  if (!freq) return null
  const match = freq.match(/\d+(\.\d+)?/)
  if (!match) return null
  const value = Number(match[0])
  if (value < 70 || value > 120) return null
  return value
}

function chipText(station: Station): string {
  return freqLabel(station.freq) || station.freq || station.city || ''
}

function hueClass(station: Station | null): string {
  const group = station?.group || ''
  if (group.includes('KBS')) return 'hue-kbs'
  if (group.includes('MBC')) return 'hue-mbc'
  if (group.includes('SBS')) return 'hue-sbs'
  if (group.includes('EBS')) return 'hue-ebs'
  if (group.includes('CBS')) return 'hue-cbs'
  if (group.includes('TBS')) return 'hue-tbs'
  if (group.includes('교통')) return 'hue-tbn'
  if (group.includes('뉴스')) return 'hue-ytn'
  if (group.includes('음악')) return 'hue-music'
  return 'hue-kbs'
}

function mark(name: string): string {
  const known = ['KBS', 'MBC', 'SBS', 'EBS', 'CBS', 'TBS', 'TBN', 'YTN']
  const hit = known.find((brand) => name.toUpperCase().startsWith(brand))
  if (hit) return hit.slice(0, 2)
  return name.replace(/\s/g, '').slice(0, 2)
}

function short(name: string): string {
  return name.replace(/^(KBS|MBC|SBS|EBS|CBS|TBS)\s*/, '')
}
