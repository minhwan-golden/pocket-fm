/** Spectral features used to separate music from speech. Pure functions, no Web Audio. */

export type FrameFeatures = {
  centroid: number
  flatness: number
  lowHigh: number
  energy: number
}

export type WindowFeatures = {
  centroid: number
  flatness: number
  lowHigh: number
  energyMean: number
  energyVar: number
}

const FLAT_LO = 200
const FLAT_HI = 6000
const LOW_LO = 50
const LOW_HI = 200
const HIGH_LO = 2000
const HIGH_HI = 6000

/**
 * One analysis frame.
 * `mag` is linear magnitude (not dB), length fftSize/2.
 */
export function frameFeatures(mag: ArrayLike<number>, sampleRate: number, fftSize = mag.length * 2): FrameFeatures {
  const binHz = sampleRate / fftSize
  let weight = 0
  let moment = 0
  let energy = 0
  let low = 0
  let high = 0
  let arith = 0
  let logSum = 0
  let flatCount = 0
  const n = mag.length
  for (let i = 1; i < n; i++) {
    const m = mag[i] > 0 ? mag[i] : 0
    const hz = i * binHz
    const power = m * m
    energy += power
    weight += m
    moment += hz * m
    if (hz >= LOW_LO && hz < LOW_HI) low += power
    if (hz >= HIGH_LO && hz < HIGH_HI) high += power
    if (hz >= FLAT_LO && hz < FLAT_HI) {
      const floor = m > 1e-12 ? m : 1e-12
      arith += floor
      logSum += Math.log(floor)
      flatCount += 1
    }
  }
  const centroid = weight > 1e-12 ? moment / weight : 0
  const flatness = flatCount > 0 ? Math.exp(logSum / flatCount) / (arith / flatCount) : 0
  const lowHigh = low / (high + 1e-12)
  return { centroid, flatness, lowHigh, energy }
}

export function summarize(frames: FrameFeatures[]): WindowFeatures {
  const n = frames.length
  if (!n) return { centroid: 0, flatness: 0, lowHigh: 0, energyMean: 0, energyVar: 0 }
  let centroid = 0
  let flatness = 0
  let lowHigh = 0
  let energy = 0
  for (const frame of frames) {
    centroid += frame.centroid
    flatness += frame.flatness
    lowHigh += frame.lowHigh
    energy += frame.energy
  }
  const energyMean = energy / n
  let energyVar = 0
  for (const frame of frames) {
    const d = frame.energy - energyMean
    energyVar += d * d
  }
  return {
    centroid: centroid / n,
    flatness: flatness / n,
    lowHigh: lowHigh / n,
    energyMean,
    energyVar: energyVar / n,
  }
}

function clamp01(value: number): number {
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

/**
 * 0 is music, 1 is talk.
 * Centroid sits higher for voice than for bass-heavy music.
 * Flatness is higher when the mid band is noise-like rather than a few tones.
 * A large low/high power ratio means bass and kick, which pulls toward music.
 * Short-term energy variance is high when the level pulses the way syllables do.
 */
export function talkScore(stats: WindowFeatures): number {
  const centroid = clamp01((stats.centroid - 600) / 1400)
  const flatness = clamp01(stats.flatness / 0.2)
  const bass = stats.lowHigh / (stats.lowHigh + 0.8)
  const cv = Math.sqrt(Math.max(0, stats.energyVar)) / (stats.energyMean + 1e-8)
  const energy = clamp01(cv / 0.6)
  return clamp01(0.24 * centroid + 0.16 * flatness + 0.32 * (1 - bass) + 0.28 * energy)
}
