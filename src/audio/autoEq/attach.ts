import { createClassifier, type EqClass } from './classify.ts'
import { dbToGain, initialModeForGenre, PRESETS, presetFor, type EqPresetName } from './presets.ts'
import { isUnsupportedEnvironment, SILENCE_NOTICE, UNSUPPORTED_NOTICE } from './support.ts'

export const CROSSFADE_SEC = 0.4
export const SILENCE_SEC = 3
export const ANALYSIS_HZ = 25
export const BAND_COUNT = 8

const BAND_EDGES = [40, 100, 200, 400, 800, 1600, 3200, 6400, 14000]

export type EqControl = 'auto' | 'music' | 'talk' | 'classical' | 'acoustic' | 'off'

export type AutoEqState = {
  supported: boolean
  control: EqControl
  mode: EqClass | 'off'
  preset: EqPresetName
  notice: string | null
  fault: 'silence' | 'unsupported' | null
  score: number
}

export type AutoEqController = {
  setManual(preset: 'music' | 'talk' | 'classical' | 'acoustic' | 'off'): void
  setAuto(): void
  setGenre(genre?: string): void
  getBands(): number[]
  getState(): AutoEqState
  subscribe(listener: (state: AutoEqState) => void): () => void
  destroy(): void
}

type AudioCtor = typeof AudioContext

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
  return w.AudioContext || w.webkitAudioContext || null
}

function inert(notice: string, fault: AutoEqState['fault']): AutoEqController {
  const state: AutoEqState = {
    supported: false,
    control: 'off',
    mode: 'off',
    preset: 'off',
    notice,
    fault,
    score: 0,
  }
  return {
    setManual() {},
    setAuto() {},
    setGenre() {},
    getBands: () => Array(BAND_COUNT).fill(0),
    getState: () => ({ ...state }),
    subscribe() {
      return () => {}
    },
    destroy() {},
  }
}

/**
 * Attach an analyser and a three-band EQ to a media element.
 * The element can be passed to createMediaElementSource only once; call
 * destroy() only when that element is about to be thrown away.
 * A few seconds of pure silence means the graph captured the audio and
 * produced nothing (CORS taint or a WebKit bug). The controller disconnects
 * and reports `fault: 'silence'` so the host can rebuild a plain element.
 */
export function attach(media: HTMLMediaElement, audioContext?: AudioContext): AutoEqController {
  if (isUnsupportedEnvironment()) return inert(UNSUPPORTED_NOTICE, 'unsupported')
  const Ctx = audioCtor()
  const created = audioContext ?? (Ctx ? new Ctx() : null)
  if (!created) return inert(UNSUPPORTED_NOTICE, 'unsupported')
  const ctx: AudioContext = created

  let source: MediaElementAudioSourceNode
  try {
    source = ctx.createMediaElementSource(media)
  } catch {
    return inert(UNSUPPORTED_NOTICE, 'unsupported')
  }

  const low = ctx.createBiquadFilter()
  low.type = 'lowshelf'
  const mid = ctx.createBiquadFilter()
  mid.type = 'peaking'
  const high = ctx.createBiquadFilter()
  high.type = 'highshelf'
  const trim = ctx.createGain()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0
  analyser.minDecibels = -90
  analyser.maxDecibels = -10

  source.connect(analyser)
  source.connect(low)
  low.connect(mid)
  mid.connect(high)
  high.connect(trim)
  trim.connect(ctx.destination)

  const classifier = createClassifier()
  const listeners = new Set<(state: AutoEqState) => void>()
  const freq = new Float32Array(analyser.frequencyBinCount)
  const time = new Float32Array(analyser.fftSize)
  const mag = new Float32Array(analyser.frequencyBinCount)
  const shown = new Float32Array(BAND_COUNT)
  let control: EqControl = 'auto'
  let genre: string | undefined
  let destroyed = false
  let heard = false
  let silentFor = 0
  let suspendedFor = 0
  let lastMediaTime = media.currentTime
  let lastTick = typeof performance !== 'undefined' ? performance.now() : Date.now()
  let primed = false

  function detected(): EqClass {
    return classifier.mode
  }

  function mode(): AutoEqState['mode'] {
    if (control === 'off') return 'off'
    if (control === 'talk') return 'talk'
    if (control === 'auto') return detected()
    return 'music'
  }

  function preset(): EqPresetName {
    if (control === 'off') return 'off'
    if (control === 'talk' || control === 'music' || control === 'classical' || control === 'acoustic') return control
    return presetFor(detected(), genre)
  }

  function state(): AutoEqState {
    return {
      supported: true,
      control,
      mode: mode(),
      preset: preset(),
      notice: null,
      fault: null,
      score: 0,
    }
  }

  let current = state()

  function publish() {
    const next = state()
    const same =
      next.mode === current.mode &&
      next.control === current.control &&
      next.preset === current.preset &&
      next.notice === current.notice &&
      next.fault === current.fault
    current = next
    if (same) return
    for (const listener of listeners) listener({ ...current })
  }

  function ramp(param: AudioParam, value: number, now: number, immediate: boolean) {
    param.cancelScheduledValues(now)
    if (immediate) {
      param.setValueAtTime(value, now)
      return
    }
    const from = Number.isFinite(param.value) ? param.value : value
    param.setValueAtTime(from, now)
    param.linearRampToValueAtTime(value, now + CROSSFADE_SEC)
  }

  function apply(name: EqPresetName, immediate: boolean) {
    const curve = PRESETS[name]
    const now = ctx.currentTime
    ramp(low.gain, curve.lowDb, now, immediate)
    ramp(low.frequency, curve.lowHz, now, immediate)
    ramp(mid.gain, curve.midDb, now, immediate)
    ramp(mid.frequency, curve.midHz, now, immediate)
    ramp(mid.Q, curve.midQ, now, immediate)
    ramp(high.gain, curve.highDb, now, immediate)
    ramp(high.frequency, curve.highHz, now, immediate)
    ramp(trim.gain, dbToGain(curve.trimDb), now, immediate)
    primed = true
  }

  apply(preset(), true)

  function finishSilence() {
    if (destroyed) return
    destroyed = true
    window.clearInterval(timer)
    try {
      source.disconnect()
      trim.disconnect()
    } catch {
      // The context may already be closing.
    }
    current = {
      supported: false,
      control: 'off',
      mode: 'off',
      preset: 'off',
      notice: SILENCE_NOTICE,
      fault: 'silence',
      score: 0,
    }
    for (const listener of listeners) listener({ ...current })
  }

  function tick() {
    if (destroyed) return
    const nowMs = performance.now()
    const dt = Math.min(0.2, Math.max(0, (nowMs - lastTick) / 1000))
    lastTick = nowMs
    if (ctx.state !== 'running') {
      void ctx.resume()
      if (!media.paused && media.readyState >= 2 && media.currentTime > 0) {
        suspendedFor += dt
        if (suspendedFor >= SILENCE_SEC) finishSilence()
      }
      return
    }
    suspendedFor = 0
    if (media.paused || media.readyState < 2) return
    const advanced = media.currentTime > lastMediaTime + 0.01
    lastMediaTime = media.currentTime
    if (!advanced) return

    analyser.getFloatTimeDomainData(time)
    let peak = 0
    for (let i = 0; i < time.length; i++) {
      const a = time[i] < 0 ? -time[i] : time[i]
      if (a > peak) peak = a
    }
    if (!heard && peak < 1e-4) {
      silentFor += dt
      if (silentFor >= SILENCE_SEC) finishSilence()
      return
    }
    if (peak >= 1e-4) {
      heard = true
      silentFor = 0
    }

    analyser.getFloatFrequencyData(freq)
    for (let i = 0; i < freq.length; i++) {
      const db = freq[i]
      mag[i] = db <= -90 ? 0 : Math.pow(10, db / 20)
    }
    const before = classifier.mode
    classifier.push(mag, ctx.sampleRate, dt, analyser.fftSize)
    if (control === 'auto' && classifier.mode !== before) {
      apply(preset(), false)
      publish()
    }
  }

  const timer = window.setInterval(tick, Math.round(1000 / ANALYSIS_HZ))

  function retarget(immediate = false) {
    apply(preset(), immediate || !primed)
    publish()
  }

  return {
    setManual(next: 'music' | 'talk' | 'classical' | 'acoustic' | 'off') {
      if (destroyed) return
      control = next
      retarget(false)
    },
    setAuto() {
      if (destroyed) return
      control = 'auto'
      retarget(false)
    },
    setGenre(next) {
      if (destroyed) return
      genre = next
      classifier.reset(initialModeForGenre(next))
      retarget(!heard)
    },
    getBands() {
      if (destroyed) return Array(BAND_COUNT).fill(0)
      analyser.getFloatFrequencyData(freq)
      const binHz = ctx.sampleRate / analyser.fftSize
      const levels = new Array<number>(BAND_COUNT)
      for (let band = 0; band < BAND_COUNT; band++) {
        const lo = Math.max(1, Math.floor(BAND_EDGES[band] / binHz))
        const hi = Math.min(freq.length - 1, Math.ceil(BAND_EDGES[band + 1] / binHz))
        let peak = -90
        for (let i = lo; i <= hi; i++) if (freq[i] > peak) peak = freq[i]
        const raw = Math.min(1, Math.max(0, (peak + 78) / 56))
        shown[band] = raw > shown[band] ? shown[band] * 0.35 + raw * 0.65 : shown[band] * 0.82 + raw * 0.18
        levels[band] = Math.max(0, Math.min(7, Math.round(shown[band] * 7)))
      }
      return levels
    },
    getState: () => ({ ...current }),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      window.clearInterval(timer)
      try {
        source.disconnect()
        low.disconnect()
        mid.disconnect()
        high.disconnect()
        trim.disconnect()
        analyser.disconnect()
      } catch {
        // Already disconnected.
      }
    },
  }
}
