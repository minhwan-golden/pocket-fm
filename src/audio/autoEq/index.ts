/*!
 * Pocket FM automatic EQ.
 * A future widget can import the built file: import { attach } from '/auto-eq.js'
 */
export { CROSSFADE_SEC, SILENCE_SEC, ANALYSIS_HZ, BAND_COUNT, attach } from './attach.ts'
export type { AutoEqController, AutoEqState, EqControl } from './attach.ts'
export {
  TALK_ENTER,
  TALK_EXIT,
  TALK_HOLD_SEC,
  MUSIC_HOLD_SEC,
  EMA_TAU_SEC,
  createClassifier,
} from './classify.ts'
export type { Classifier, ClassifierSnapshot, EqClass } from './classify.ts'
export { frameFeatures, summarize, talkScore } from './features.ts'
export type { FrameFeatures, WindowFeatures } from './features.ts'
export { PRESETS, PRESET_GAINS, PRESET_LABEL, dbToGain, genreFamily, initialModeForGenre, presetFor } from './presets.ts'
export type { EqCurve, EqPresetName, GenreFamily } from './presets.ts'
export { IOS_SHEET, SILENCE_NOTICE, UNSUPPORTED_NOTICE, isIosDevice, isUnsupportedEnvironment } from './support.ts'
export type { UaEnv } from './support.ts'
