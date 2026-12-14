/** Biquad curves. Gains are dB. The output trim keeps boosted presets from getting louder. */

export type EqPresetName = 'music' | 'talk' | 'classical' | 'acoustic' | 'off'
export type GenreFamily = 'classical' | 'acoustic' | 'talk' | 'music'

export type EqCurve = {
  lowDb: number
  lowHz: number
  midDb: number
  midHz: number
  midQ: number
  highDb: number
  highHz: number
  trimDb: number
}

export const PRESETS: Record<EqPresetName, EqCurve> = {
  music: { lowDb: 3.5, lowHz: 110, midDb: 2, midHz: 2800, midQ: 0.9, highDb: 2.5, highHz: 9000, trimDb: -2 },
  talk: { lowDb: -7, lowHz: 140, midDb: 4.5, midHz: 3000, midQ: 1, highDb: 1.5, highHz: 8000, trimDb: -1.5 },
  classical: { lowDb: 1.5, lowHz: 90, midDb: -2, midHz: 2500, midQ: 0.8, highDb: 1, highHz: 10000, trimDb: -1 },
  acoustic: { lowDb: 2, lowHz: 100, midDb: -1, midHz: 450, midQ: 0.8, highDb: 0.5, highHz: 8000, trimDb: -1 },
  off: { lowDb: 0, lowHz: 110, midDb: 0, midHz: 1000, midQ: 0.7, highDb: 0, highHz: 8000, trimDb: 0 },
}

export function genreFamily(genre?: string): GenreFamily {
  const text = (genre || '').trim().toLowerCase()
  if (!text) return 'music'
  if (/classic|클래식/.test(text)) return 'classical'
  if (/국악|jazz|재즈|acoustic/.test(text)) return 'acoustic'
  if (/news|뉴스|talk|토크|시사|교통|traffic|education|교육|spoken/.test(text)) return 'talk'
  return 'music'
}

/** Talk stations start on the voice curve. Music stations start on a music curve. */
export function initialModeForGenre(genre?: string): 'music' | 'talk' {
  return genreFamily(genre) === 'talk' ? 'talk' : 'music'
}

/**
 * Detected class picks the family. Genre metadata picks the music variant
 * (classical, acoustic, or the default music curve). Voice always uses talk.
 */
export function presetFor(mode: 'music' | 'talk' | 'off', genre?: string): EqPresetName {
  if (mode === 'off') return 'off'
  if (mode === 'talk') return 'talk'
  const family = genreFamily(genre)
  if (family === 'classical') return 'classical'
  if (family === 'acoustic') return 'acoustic'
  return 'music'
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20)
}

/** Names shown on the LCD and the EQ sheet. Gains are the five drawn bands. */
export const PRESET_LABEL: Record<EqPresetName, string> = {
  music: '팝 부스트',
  talk: '말소리 또렷',
  classical: '클래식 와이드',
  acoustic: 'AM 보정',
  off: '원음 그대로',
}

export const PRESET_GAINS: Record<EqPresetName, [number, number, number, number, number]> = {
  music: [3.5, -1, 0.5, 2, 2.5],
  talk: [-7, -3.5, 2, 4.5, 1.5],
  classical: [1.5, 0, -2, 1, 1],
  acoustic: [2, -1, 0, 0.5, 0.5],
  off: [0, 0, 0, 0, 0],
}
