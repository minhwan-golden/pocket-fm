import { frameFeatures, summarize, talkScore, type FrameFeatures } from './features.ts'

export const TALK_ENTER = 0.62
export const TALK_EXIT = 0.38
export const TALK_HOLD_SEC = 2.5
export const MUSIC_HOLD_SEC = 3
export const EMA_TAU_SEC = 0.5
export const WINDOW_SEC = 1.2

export type EqClass = 'music' | 'talk'

export type ClassifierOptions = {
  talkEnter?: number
  talkExit?: number
  talkHoldSec?: number
  musicHoldSec?: number
  emaTauSec?: number
  windowSec?: number
  initialMode?: EqClass
}

export type ClassifierSnapshot = {
  mode: EqClass
  score: number
  raw: number
  pendingSec: number
}

type Stored = FrameFeatures & { dt: number }

/**
 * Smooths the talk score, then switches only after the new class has won
 * every vote for a few seconds. Scores between the two thresholds count
 * as neither class, so a weak frame cannot extend a streak.
 */
export function createClassifier(options: ClassifierOptions = {}) {
  const talkEnter = options.talkEnter ?? TALK_ENTER
  const talkExit = options.talkExit ?? TALK_EXIT
  const talkHoldSec = options.talkHoldSec ?? TALK_HOLD_SEC
  const musicHoldSec = options.musicHoldSec ?? MUSIC_HOLD_SEC
  const emaTauSec = options.emaTauSec ?? EMA_TAU_SEC
  const windowSec = options.windowSec ?? WINDOW_SEC
  let mode: EqClass = options.initialMode ?? 'music'
  let score = mode === 'talk' ? 0.8 : 0.2
  let pendingSec = 0
  const frames: Stored[] = []

  function snapshot(raw: number): ClassifierSnapshot {
    return { mode, score, raw, pendingSec }
  }

  function vote(raw: number, dt: number): ClassifierSnapshot {
    const tau = Math.max(1e-4, emaTauSec)
    const alpha = 1 - Math.exp(-Math.max(0, dt) / tau)
    score += alpha * (raw - score)
    if (mode === 'music') {
      if (score >= talkEnter) pendingSec += dt
      else pendingSec = 0
      if (pendingSec >= talkHoldSec) {
        mode = 'talk'
        pendingSec = 0
      }
    } else if (score <= talkExit) {
      pendingSec += dt
      if (pendingSec >= musicHoldSec) {
        mode = 'music'
        pendingSec = 0
      }
    } else {
      pendingSec = 0
    }
    return snapshot(raw)
  }

  return {
    get mode() {
      return mode
    },
    reset(next: EqClass) {
      mode = next
      score = next === 'talk' ? 0.8 : 0.2
      pendingSec = 0
      frames.length = 0
    },
    /** Test seam: feed a score that the feature stage already decided. */
    pushScore(raw: number, dt: number): ClassifierSnapshot {
      return vote(raw, dt)
    },
    push(mag: ArrayLike<number>, sampleRate: number, dt: number, fftSize?: number): ClassifierSnapshot {
      const features = frameFeatures(mag, sampleRate, fftSize)
      frames.push({ ...features, dt })
      let span = 0
      let cut = 0
      for (let i = frames.length - 1; i >= 0; i--) {
        span += frames[i].dt
        if (span >= windowSec) {
          cut = i
          break
        }
      }
      if (cut > 0) frames.splice(0, cut)
      const stats = summarize(frames)
      if (stats.energyMean < 1e-6) return snapshot(score)
      return vote(talkScore(stats), dt)
    },
  }
}

export type Classifier = ReturnType<typeof createClassifier>
