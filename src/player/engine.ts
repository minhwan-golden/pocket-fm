import type Hls from 'hls.js'
import { attach, isUnsupportedEnvironment, SILENCE_NOTICE, UNSUPPORTED_NOTICE, type AutoEqController, type AutoEqState, type EqControl } from '../audio/autoEq/index.ts'
import { CURATED } from '../../shared/stations.ts'
import { isHlsUrl, sleepFadeVolume } from '../../shared/media.ts'
import type { Station } from '../../shared/types.ts'
import { resolveStation } from '../api.ts'

export type PlayerStatus = 'idle' | 'resolving' | 'buffering' | 'playing' | 'paused' | 'error'

export type PlayerSnapshot = {
  status: PlayerStatus
  station: Station | null
  error: string | null
  volume: number
  sleepRemainingMs: number | null
  sleepNote: string | null
  mirrorIndex: number
  mirrorCount: number
  resolveCount: number
  queue: Station[]
  eq: AutoEqState
}

const EQ_IDLE: AutoEqState = {
  supported: true,
  control: 'auto',
  mode: 'music',
  preset: 'music',
  notice: null,
  fault: null,
  score: 0,
}

function initialEq(): AutoEqState {
  if (typeof navigator !== 'undefined' && isUnsupportedEnvironment()) {
    return { ...EQ_IDLE, supported: false, control: 'off', mode: 'off', preset: 'off', notice: UNSUPPORTED_NOTICE, fault: 'unsupported' }
  }
  return { ...EQ_IDLE }
}

const FAIL_MESSAGE = '이 방송을 재생하지 못했어요. 전파가 약하거나 주소가 막혀 있어요.'

let HlsLib: typeof import('hls.js').default | null = null

async function loadHls() {
  if (!HlsLib) HlsLib = (await import('hls.js')).default
  return HlsLib
}

export class RadioEngine {
  private token = 0
  private attempt = 0
  private failingAttempt = -1
  private listener: ((snap: PlayerSnapshot) => void) | undefined
  private onPlayed: ((station: Station) => void) | undefined
  private media: HTMLMediaElement | null = null
  private mediaIsVideo = false
  private preferVideo = false
  private hls: Hls | null = null
  private status: PlayerStatus = 'idle'
  private station: Station | null = null
  private queue: Station[] = []
  private error: string | null = null
  private userVolume = 0.8
  private urls: string[] = []
  private proxyPaths: string[] = []
  private kind: 'hls' | 'audio' = 'hls'
  private mirrorIndex = 0
  private forceProxy = false
  private triedProxy = false
  private refreshCount = 0
  private resolveCount = 0
  private sleepEnds: number | null = null
  private sleepTotal = 0
  private sleepTimer: ReturnType<typeof setInterval> | null = null
  private sleepNote: string | null = null
  private sleepNoteTimer: ReturnType<typeof setTimeout> | null = null
  private audioCtx: AudioContext | null = null
  private eq: AutoEqController | null = null
  private eqMedia: HTMLMediaElement | null = null
  private eqView: AutoEqState = initialEq()
  private eqControl: EqControl = 'auto'
  private eqBlocked = false
  private eqGenreFor: string | null = null
  private discardMedia = false

  constructor() {
    this.bindSession()
  }

  subscribe(listener: (snap: PlayerSnapshot) => void) {
    this.listener = listener
    listener(this.snapshot())
    return () => {
      if (this.listener === listener) this.listener = undefined
    }
  }

  setPlayedHandler(handler: (station: Station) => void) {
    this.onPlayed = handler
  }

  snapshot(): PlayerSnapshot {
    return {
      status: this.status,
      station: this.station,
      error: this.error,
      volume: this.userVolume,
      sleepRemainingMs: this.sleepEnds ? Math.max(0, this.sleepEnds - Date.now()) : null,
      sleepNote: this.sleepNote,
      mirrorIndex: this.urls.length ? this.mirrorIndex : 0,
      mirrorCount: this.urls.length,
      resolveCount: this.resolveCount,
      queue: this.queue,
      eq: this.eqView,
    }
  }

  remember(station: Station) {
    this.station = station
    this.queue = station.source === 'curated' ? CURATED : [station]
    this.status = 'idle'
    this.emit()
  }

  async play(station: Station, queue?: Station[]) {
    this.prepareAudio()
    this.token += 1
    const token = this.token
    this.station = station
    this.queue = queue && queue.length ? queue : CURATED
    this.refreshCount = 0
    this.triedProxy = false
    this.forceProxy = false
    this.preferVideo = false
    this.error = null
    this.status = 'resolving'
    this.emit()
    await this.loadAndAttach(token, true)
  }

  toggle() {
    if (this.status === 'playing' || this.status === 'buffering' || this.status === 'resolving') {
      this.pause()
      return
    }
    this.resume()
  }

  pause() {
    if (this.status === 'resolving') this.token += 1
    this.cancelSleep(true)
    this.media?.pause()
    if (this.station) this.status = 'paused'
    this.emit()
  }

  resume() {
    if (!this.station) return
    this.prepareAudio()
    if (this.media && (this.hls || this.media.getAttribute('src')) && this.status === 'paused') {
      void this.media.play().then(() => {
        this.status = 'playing'
        this.error = null
        this.emit()
      }).catch(() => {
        if (this.station) void this.play(this.station, this.queue)
      })
      return
    }
    void this.play(this.station, this.queue)
  }

  skip(delta: number) {
    const queue = this.queue.length ? this.queue : CURATED
    if (!queue.length) return
    const current = queue.findIndex((item) => item.id === this.station?.id)
    const index = current < 0 ? (delta > 0 ? 0 : queue.length - 1) : (current + delta + queue.length) % queue.length
    const next = queue[index]
    if (next) void this.play(next, queue)
  }

  nextMirror() {
    if (!this.station) return
    const token = this.token
    if (this.mirrorIndex + 1 < this.urls.length) {
      this.mirrorIndex += 1
      void this.attach(token)
      return
    }
    this.refreshCount = 0
    void this.loadAndAttach(token, true)
  }

  async simulateExpired() {
    if (!this.station) return
    const token = this.token
    this.urls = ['https://127.0.0.1:9/expired.m3u8']
    this.proxyPaths = ['/api/media?exp=1&sig=bad&u=https%3A%2F%2F127.0.0.1%3A9%2Fexpired.m3u8']
    this.kind = 'hls'
    this.mirrorIndex = 0
    this.triedProxy = true
    this.forceProxy = false
    this.refreshCount = 0
    await this.attach(token)
  }

  setVolume(value: number) {
    this.userVolume = Math.min(1, Math.max(0, value))
    if (this.media) this.media.volume = this.audibleVolume()
    this.emit()
  }

  bumpVolume(delta: number) {
    this.setVolume(Math.round((this.userVolume + delta) * 20) / 20)
  }

  startSleep(ms: number) {
    this.cancelSleep(false)
    if (ms <= 0) {
      if (this.media) this.media.volume = this.userVolume
      this.sleepNote = null
      this.emit()
      return
    }
    this.sleepTotal = ms
    this.sleepEnds = Date.now() + ms
    this.sleepNote = null
    if (this.media) this.media.volume = this.audibleVolume()
    this.sleepTimer = setInterval(() => this.tickSleep(), 200)
    this.emit()
  }

  clearSleep() {
    this.cancelSleep(true)
    this.sleepNote = null
    this.emit()
  }

  setEqAuto() {
    if (!this.eqView.supported || this.eqBlocked) return
    this.eqControl = 'auto'
    this.eq?.setAuto()
    if (this.eq) this.eqView = this.eq.getState()
    else this.eqView = { ...this.eqView, control: 'auto' }
    this.emit()
  }

  setEqManual(preset: 'music' | 'talk' | 'classical' | 'acoustic' | 'off') {
    if (!this.eqView.supported || this.eqBlocked) return
    this.eqControl = preset
    this.eq?.setManual(preset)
    if (this.eq) this.eqView = this.eq.getState()
    else this.eqView = { ...this.eqView, control: preset, mode: preset === 'off' ? 'off' : preset === 'talk' ? 'talk' : 'music', preset: preset === 'off' ? 'off' : preset }
    this.emit()
  }

  readEqBands(): number[] {
    return this.eq?.getBands() ?? [0, 0, 0, 0, 0, 0, 0, 0]
  }

  dispose() {
    this.token += 1
    this.cancelSleep(false)
    this.eq?.destroy()
    this.eq = null
    this.eqMedia = null
    void this.audioCtx?.close()
    this.audioCtx = null
    this.destroyGraph()
    this.media?.remove()
    this.media = null
  }

  private async loadAndAttach(token: number, fresh: boolean) {
    if (!this.station || token !== this.token) return
    this.status = 'resolving'
    this.error = null
    this.emit()
    try {
      const resolved = await resolveStation(this.station.id, fresh)
      if (token !== this.token) return
      this.resolveCount += 1
      this.urls = resolved.urls
      this.proxyPaths = resolved.proxyPaths
      this.kind = resolved.kind
      this.mirrorIndex = 0
      this.triedProxy = false
      this.forceProxy = false
      await this.attach(token)
    } catch (error) {
      if (token !== this.token) return
      this.status = 'error'
      this.error = error instanceof Error ? error.message : '방송 주소를 받지 못했어요.'
      this.emit()
    }
  }

  private async attach(token: number) {
    if (token !== this.token) return
    const attempt = ++this.attempt
    const original = this.urls[this.mirrorIndex]
    if (!original) {
      await this.failCurrent(token)
      return
    }
    const pageHttps = typeof location !== 'undefined' && location.protocol === 'https:'
    const viaProxy = this.forceProxy || (pageHttps && original.startsWith('http:'))
    const playUrl = viaProxy ? this.proxyPaths[this.mirrorIndex] || original : original
    const hlsStream = this.kind === 'hls' || isHlsUrl(original)

    this.destroyGraph()
    const media = this.ensureMedia(this.preferVideo)
    // CORS must be set before src. A direct stream the analyser cannot read
    // fails here and failCurrent falls through to the signed /api/media proxy.
    if (this.wantsEq()) media.crossOrigin = 'anonymous'
    else media.crossOrigin = null
    media.volume = this.audibleVolume()
    this.status = 'buffering'
    this.error = null
    this.emit()

    const fail = () => {
      if (attempt !== this.attempt || token !== this.token) return
      void this.failCurrent(token)
    }

    if (hlsStream) {
      const HlsPlayer = await loadHls()
      if (!HlsPlayer.isSupported()) {
        const nativeHls = media.canPlayType('application/vnd.apple.mpegurl') !== ''
        if (!nativeHls) {
          this.status = 'error'
          this.error = '이 브라우저에서는 이 방송을 재생할 수 없어요.'
          this.emit()
          return
        }
        media.onerror = () => fail()
        media.src = playUrl
        try {
          await media.play()
        } catch (error) {
          this.onPlayRejected(error, attempt, fail)
        }
        return
      }
      const player = new HlsPlayer({
        enableWorker: false,
        lowLatencyMode: false,
        liveDurationInfinity: true,
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 8000,
        levelLoadingMaxRetry: 1,
        fragLoadingTimeOut: 12000,
        fragLoadingMaxRetry: 2,
        backBufferLength: 30,
      })
      this.hls = player
      player.on(HlsPlayer.Events.ERROR, (_event, data) => {
        if (!data.fatal || attempt !== this.attempt) return
        const details = String(data.details || '')
        if (!this.preferVideo && /codec/i.test(details)) {
          this.preferVideo = true
          player.destroy()
          if (this.hls === player) this.hls = null
          void this.attach(token)
          return
        }
        player.destroy()
        if (this.hls === player) this.hls = null
        fail()
      })
      player.on(HlsPlayer.Events.MANIFEST_PARSED, () => {
        if (attempt !== this.attempt) return
        void media.play().catch((error: unknown) => this.onPlayRejected(error, attempt, fail))
      })
      player.loadSource(playUrl)
      player.attachMedia(media)
      return
    }

    media.onerror = () => fail()
    media.src = playUrl
    try {
      await media.play()
    } catch (error) {
      this.onPlayRejected(error, attempt, fail)
    }
  }

  private onPlayRejected(error: unknown, attempt: number, fail: () => void) {
    if (attempt !== this.attempt) return
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      this.status = 'paused'
      this.error = '재생 버튼을 한 번 더 눌러 주세요.'
      this.emit()
      return
    }
    fail()
  }

  private async failCurrent(token: number) {
    if (token !== this.token) return
    if (this.failingAttempt === this.attempt) return
    this.failingAttempt = this.attempt
    if (this.mirrorIndex + 1 < this.urls.length) {
      this.mirrorIndex += 1
      await this.attach(token)
      return
    }
    if (!this.triedProxy && this.urls.some((url) => url.startsWith('https://'))) {
      this.triedProxy = true
      this.forceProxy = true
      this.mirrorIndex = 0
      await this.attach(token)
      return
    }
    if (this.refreshCount < 2) {
      this.refreshCount += 1
      await this.loadAndAttach(token, true)
      return
    }
    this.status = 'error'
    this.error = FAIL_MESSAGE
    this.emit()
  }

  private ensureMedia(video: boolean): HTMLMediaElement {
    if (this.media && this.mediaIsVideo === video && !this.discardMedia) return this.media
    this.discardMedia = false
    this.eq?.destroy()
    this.eq = null
    this.eqMedia = null
    this.destroyGraph()
    this.media?.remove()
    const element = document.createElement(video ? 'video' : 'audio')
    element.preload = 'none'
    element.setAttribute('playsinline', 'true')
    element.setAttribute('webkit-playsinline', 'true')
    if (element instanceof HTMLVideoElement) element.playsInline = true
    element.className = 'media-sink'
    element.volume = this.userVolume
    document.body.appendChild(element)
    this.media = element
    this.mediaIsVideo = video
    this.bindMedia(element)
    return element
  }

  private bindMedia(media: HTMLMediaElement) {
    media.onplaying = () => {
      this.status = 'playing'
      this.error = null
      if (this.station) this.onPlayed?.(this.station)
      this.syncEq()
      this.emit()
    }
    media.onwaiting = () => {
      if (this.status === 'playing') {
        this.status = 'buffering'
        this.emit()
      }
    }
  }

  private destroyGraph() {
    if (this.media) this.media.onerror = null
    if (this.hls) {
      this.hls.destroy()
      this.hls = null
    }
    if (this.media) {
      this.media.pause()
      this.media.removeAttribute('src')
      this.media.load()
    }
  }

  private audibleVolume(): number {
    if (!this.sleepEnds) return this.userVolume
    return sleepFadeVolume(this.sleepEnds - Date.now(), this.sleepTotal, this.userVolume)
  }

  private tickSleep() {
    if (!this.sleepEnds) return
    const remaining = this.sleepEnds - Date.now()
    if (remaining <= 0) {
      this.finishSleep()
      return
    }
    if (this.media) this.media.volume = sleepFadeVolume(remaining, this.sleepTotal, this.userVolume)
    this.emit()
  }

  private finishSleep() {
    this.cancelSleep(false)
    if (this.media) {
      this.media.pause()
      this.media.volume = this.userVolume
    }
    if (this.station) this.status = 'paused'
    this.sleepNote = '취침 예약으로 멈췄어요.'
    this.emit()
    this.sleepNoteTimer = setTimeout(() => {
      if (this.sleepNote === '취침 예약으로 멈췄어요.') {
        this.sleepNote = null
        this.emit()
      }
    }, 4000)
  }

  private cancelSleep(restore: boolean) {
    if (this.sleepTimer) clearInterval(this.sleepTimer)
    this.sleepTimer = null
    if (this.sleepNoteTimer) clearTimeout(this.sleepNoteTimer)
    this.sleepNoteTimer = null
    this.sleepEnds = null
    this.sleepTotal = 0
    if (restore && this.media) this.media.volume = this.userVolume
  }

  private wantsEq(): boolean {
    return this.eqView.supported && !this.eqBlocked
  }

  private prepareAudio() {
    if (!this.wantsEq() || typeof window === 'undefined') return
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    if (!this.audioCtx || this.audioCtx.state === 'closed') this.audioCtx = new Ctx()
    void this.audioCtx.resume()
  }

  private syncEq() {
    if (!this.wantsEq() || !this.media) return
    if (this.eq && this.eqMedia !== this.media) {
      this.eq.destroy()
      this.eq = null
      this.eqMedia = null
    }
    if (!this.eq) {
      const controller = attach(this.media, this.audioCtx ?? undefined)
      const initial = controller.getState()
      if (!initial.supported) {
        this.eqView = initial
        this.eqBlocked = true
        controller.destroy()
        return
      }
      this.eq = controller
      this.eqMedia = this.media
      if (this.eqControl === 'auto') controller.setAuto()
      else controller.setManual(this.eqControl)
      controller.subscribe((next) => {
        if (next.fault === 'silence') {
          this.recoverSilentEq()
          return
        }
        this.eqView = next
        this.emit()
      })
    }
    if (this.station && this.eqGenreFor !== this.station.id) {
      this.eqGenreFor = this.station.id
      if (this.eqControl !== 'off') {
        this.eqControl = 'auto'
        this.eq.setAuto()
      }
      this.eq.setGenre(this.station.genre)
    }
    this.eqView = this.eq.getState()
  }

  private recoverSilentEq() {
    if (this.eqBlocked) return
    this.eqBlocked = true
    this.eqView = {
      supported: false,
      control: 'off',
      mode: 'off',
      preset: 'off',
      notice: SILENCE_NOTICE,
      fault: 'silence',
      score: 0,
    }
    const dead = this.eq
    this.eq = null
    this.eqMedia = null
    dead?.destroy()
    this.discardMedia = true
    this.emit()
    void this.attach(this.token)
  }

  private emit() {
    this.publishSession()
    this.listener?.(this.snapshot())
  }

  private bindSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
    const pairs: [MediaSessionAction, () => void][] = [
      ['play', () => this.resume()],
      ['pause', () => this.pause()],
      ['previoustrack', () => this.skip(-1)],
      ['nexttrack', () => this.skip(1)],
      ['stop', () => this.pause()],
    ]
    for (const [name, fn] of pairs) {
      try {
        navigator.mediaSession.setActionHandler(name, fn)
      } catch {
        // This browser does not support the action.
      }
    }
  }

  private publishSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !this.station) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.station.name,
        artist: this.station.city || '포켓FM',
        album: '포켓FM',
        artwork: [
          {
            src: new URL('/icons/icon-192.png', location.origin).href,
            sizes: '192x192',
            type: 'image/png',
          },
        ],
      })
      navigator.mediaSession.playbackState = this.status === 'playing' ? 'playing' : 'paused'
    } catch {
      // Artwork can be rejected before the icon exists. Metadata is optional.
    }
  }
}
