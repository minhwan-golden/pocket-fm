import assert from 'node:assert/strict'
import test from 'node:test'
import { createClassifier, MUSIC_HOLD_SEC, TALK_ENTER, TALK_EXIT, TALK_HOLD_SEC } from '../src/audio/autoEq/classify.ts'
import { frameFeatures, summarize, talkScore } from '../src/audio/autoEq/features.ts'
import { initialModeForGenre, PRESETS, presetFor } from '../src/audio/autoEq/presets.ts'
import { isUnsupportedEnvironment, UNSUPPORTED_NOTICE } from '../src/audio/autoEq/support.ts'

const SAMPLE_RATE = 22050
const FFT_SIZE = 512
const BINS = FFT_SIZE / 2
const BIN_HZ = SAMPLE_RATE / FFT_SIZE

function emptySpectrum(): Float32Array {
  return new Float32Array(BINS)
}

function musicSpectrum(): Float32Array {
  const mag = emptySpectrum()
  mag.fill(1e-4)
  const peaks: [number, number][] = [
    [86, 1],
    [172, 0.72],
    [440, 0.34],
    [880, 0.16],
  ]
  for (const [hz, amp] of peaks) mag[Math.round(hz / BIN_HZ)] = amp
  return mag
}

function talkSpectrum(gain: number): Float32Array {
  const mag = emptySpectrum()
  for (let i = 1; i < BINS; i++) {
    const hz = i * BIN_HZ
    if (hz < 250) mag[i] = 0.02 * gain
    else if (hz < 3800) mag[i] = (0.45 + 0.2 * Math.sin(i * 1.3)) * gain
    else mag[i] = 0.04 * gain
  }
  return mag
}

test('music spectrum is tonal, bass-heavy, and scores as music', () => {
  const frame = frameFeatures(musicSpectrum(), SAMPLE_RATE, FFT_SIZE)
  assert.ok(frame.centroid < 800, `centroid ${frame.centroid}`)
  assert.ok(frame.flatness < 0.15, `flatness ${frame.flatness}`)
  assert.ok(frame.lowHigh > 2, `low/high ${frame.lowHigh}`)
  const score = talkScore(summarize([frame, frame, frame, frame]))
  assert.ok(score < TALK_EXIT, `score ${score}`)
})

test('speech-like spectrum is brighter, flatter, and scores as talk', () => {
  const loud = frameFeatures(talkSpectrum(1), SAMPLE_RATE, FFT_SIZE)
  const quiet = frameFeatures(talkSpectrum(0.08), SAMPLE_RATE, FFT_SIZE)
  const frames = []
  for (let i = 0; i < 16; i++) frames.push(i % 2 === 0 ? loud : quiet)
  const stats = summarize(frames)
  assert.ok(stats.centroid > 1200, `centroid ${stats.centroid}`)
  assert.ok(stats.flatness > 0.2, `flatness ${stats.flatness}`)
  assert.ok(stats.lowHigh < 0.5, `low/high ${stats.lowHigh}`)
  assert.ok(stats.energyVar > 0, 'energy should pulse')
  const score = talkScore(stats)
  assert.ok(score > TALK_ENTER, `score ${score}`)
})

test('classifier stays on music for a steady rhythm tone', () => {
  const clf = createClassifier()
  const mag = musicSpectrum()
  let snap = clf.push(mag, SAMPLE_RATE, 0.04, FFT_SIZE)
  for (let t = 0.04; t < 5; t += 0.04) snap = clf.push(mag, SAMPLE_RATE, 0.04, FFT_SIZE)
  assert.equal(snap.mode, 'music')
  assert.ok(snap.raw < TALK_EXIT, `raw ${snap.raw}`)
})

test('classifier switches to talk after a few seconds of speech spectra', () => {
  const clf = createClassifier()
  let snap = clf.push(talkSpectrum(1), SAMPLE_RATE, 0.04, FFT_SIZE)
  for (let i = 1; i < 130; i++) {
    const gain = i % 2 === 0 ? 1 : 0.08
    snap = clf.push(talkSpectrum(gain), SAMPLE_RATE, 0.04, FFT_SIZE)
  }
  assert.equal(snap.mode, 'talk')
  assert.ok(snap.score > TALK_ENTER, `score ${snap.score}`)
})

test('classifier returns to music only after the music hold', () => {
  const clf = createClassifier({ initialMode: 'talk' })
  const mag = musicSpectrum()
  let snap = clf.push(mag, SAMPLE_RATE, 0.04, FFT_SIZE)
  const framesBefore = Math.floor(MUSIC_HOLD_SEC / 0.04) - 5
  for (let i = 0; i < framesBefore; i++) snap = clf.push(mag, SAMPLE_RATE, 0.04, FFT_SIZE)
  assert.equal(snap.mode, 'talk')
  for (let i = 0; i < 40; i++) snap = clf.push(mag, SAMPLE_RATE, 0.04, FFT_SIZE)
  assert.equal(snap.mode, 'music')
})

test('hysteresis waits 2.5s of talk votes and 3s of music votes', () => {
  const clf = createClassifier({ emaTauSec: 0.001 })
  let snap = clf.pushScore(0.95, 2.4)
  assert.equal(snap.mode, 'music')
  assert.ok(snap.pendingSec >= 2.4)
  snap = clf.pushScore(0.95, 0.1)
  assert.equal(snap.mode, 'talk')
  assert.equal(snap.pendingSec, 0)

  snap = clf.pushScore(0.05, 2.9)
  assert.equal(snap.mode, 'talk')
  snap = clf.pushScore(0.05, 0.1)
  assert.equal(snap.mode, 'music')
})

test('a dip below the talk threshold resets the vote streak', () => {
  const clf = createClassifier({ emaTauSec: 0.001 })
  clf.pushScore(0.95, 2)
  const dipped = clf.pushScore(0.5, 0.2)
  assert.equal(dipped.mode, 'music')
  assert.equal(dipped.pendingSec, 0)
  const again = clf.pushScore(0.95, 2)
  assert.equal(again.mode, 'music')
  assert.ok(again.pendingSec < TALK_HOLD_SEC)
  const switched = clf.pushScore(0.95, 0.5)
  assert.equal(switched.mode, 'talk')
})

test('scores inside the gap are not votes for either class', () => {
  const clf = createClassifier({ emaTauSec: 0.001 })
  const snap = clf.pushScore(0.5, 10)
  assert.equal(snap.mode, 'music')
  assert.equal(snap.pendingSec, 0)
})

test('genre metadata picks the music curve and the starting class', () => {
  assert.equal(initialModeForGenre('뉴스'), 'talk')
  assert.equal(initialModeForGenre('교통'), 'talk')
  assert.equal(initialModeForGenre('클래식'), 'music')
  assert.equal(initialModeForGenre('k-pop'), 'music')
  assert.equal(presetFor('talk', '클래식'), 'talk')
  assert.equal(presetFor('music', '클래식'), 'classical')
  assert.equal(presetFor('music', '국악'), 'acoustic')
  assert.equal(presetFor('music', '뉴스'), 'music')
  assert.equal(presetFor('music', undefined), 'music')
  assert.equal(presetFor('off', '음악'), 'off')
  assert.ok(PRESETS.talk.lowDb < 0)
  assert.ok(PRESETS.music.lowDb > 0)
  assert.ok(PRESETS.talk.midDb > PRESETS.music.midDb)
  assert.equal(PRESETS.off.lowDb, 0)
  assert.equal(PRESETS.off.midDb, 0)
  assert.equal(PRESETS.off.highDb, 0)
  assert.equal(PRESETS.off.trimDb, 0)
})

test('browser stations keep tags and bitrate for EQ presets', async () => {
  const { toStation } = await import('../server/radiobrowser.ts')
  const station = toStation({
    stationuuid: 'abc',
    name: 'Test FM',
    tags: 'pop, dance',
    bitrate: 128,
    codec: 'AAC',
  })
  assert.equal(station?.tags, 'pop, dance')
  assert.equal(station?.bitrate, 128)
  assert.equal(station?.genre, 'pop')
  assert.equal(station?.codec, 'AAC')
})

test('iPhone and iPad cannot host the EQ graph; desktop Safari can', () => {
  const chrome = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    hasAudioContext: true,
  }
  const iphone = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    hasAudioContext: true,
  }
  const ipadChrome = {
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    hasAudioContext: true,
  }
  const safari = {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    hasAudioContext: true,
  }
  const android = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    hasAudioContext: true,
  }
  const firefox = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0',
    hasAudioContext: true,
  }
  assert.equal(isUnsupportedEnvironment(chrome), false)
  assert.equal(isUnsupportedEnvironment(android), false)
  assert.equal(isUnsupportedEnvironment(firefox), false)
  assert.equal(isUnsupportedEnvironment(safari), false)
  assert.equal(isUnsupportedEnvironment(iphone), true)
  assert.equal(isUnsupportedEnvironment(ipadChrome), true)
  assert.equal(isUnsupportedEnvironment({ userAgent: chrome.userAgent, platform: 'MacIntel', maxTouchPoints: 5, hasAudioContext: true }), true)
  assert.equal(isUnsupportedEnvironment({ ...chrome, hasAudioContext: false }), true)
  assert.ok(UNSUPPORTED_NOTICE.includes('EQ'))
})
