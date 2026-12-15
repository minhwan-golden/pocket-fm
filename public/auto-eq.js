// src/audio/autoEq/features.ts
var FLAT_LO = 200;
var FLAT_HI = 6e3;
var LOW_LO = 50;
var LOW_HI = 200;
var HIGH_LO = 2e3;
var HIGH_HI = 6e3;
function frameFeatures(mag, sampleRate, fftSize = mag.length * 2) {
  const binHz = sampleRate / fftSize;
  let weight = 0;
  let moment = 0;
  let energy = 0;
  let low = 0;
  let high = 0;
  let arith = 0;
  let logSum = 0;
  let flatCount = 0;
  const n = mag.length;
  for (let i = 1; i < n; i++) {
    const m = mag[i] > 0 ? mag[i] : 0;
    const hz = i * binHz;
    const power = m * m;
    energy += power;
    weight += m;
    moment += hz * m;
    if (hz >= LOW_LO && hz < LOW_HI) low += power;
    if (hz >= HIGH_LO && hz < HIGH_HI) high += power;
    if (hz >= FLAT_LO && hz < FLAT_HI) {
      const floor = m > 1e-12 ? m : 1e-12;
      arith += floor;
      logSum += Math.log(floor);
      flatCount += 1;
    }
  }
  const centroid = weight > 1e-12 ? moment / weight : 0;
  const flatness = flatCount > 0 ? Math.exp(logSum / flatCount) / (arith / flatCount) : 0;
  const lowHigh = low / (high + 1e-12);
  return { centroid, flatness, lowHigh, energy };
}
function summarize(frames) {
  const n = frames.length;
  if (!n) return { centroid: 0, flatness: 0, lowHigh: 0, energyMean: 0, energyVar: 0 };
  let centroid = 0;
  let flatness = 0;
  let lowHigh = 0;
  let energy = 0;
  for (const frame of frames) {
    centroid += frame.centroid;
    flatness += frame.flatness;
    lowHigh += frame.lowHigh;
    energy += frame.energy;
  }
  const energyMean = energy / n;
  let energyVar = 0;
  for (const frame of frames) {
    const d = frame.energy - energyMean;
    energyVar += d * d;
  }
  return {
    centroid: centroid / n,
    flatness: flatness / n,
    lowHigh: lowHigh / n,
    energyMean,
    energyVar: energyVar / n
  };
}
function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}
function talkScore(stats) {
  const centroid = clamp01((stats.centroid - 600) / 1400);
  const flatness = clamp01(stats.flatness / 0.2);
  const bass = stats.lowHigh / (stats.lowHigh + 0.8);
  const cv = Math.sqrt(Math.max(0, stats.energyVar)) / (stats.energyMean + 1e-8);
  const energy = clamp01(cv / 0.6);
  return clamp01(0.24 * centroid + 0.16 * flatness + 0.32 * (1 - bass) + 0.28 * energy);
}

// src/audio/autoEq/classify.ts
var TALK_ENTER = 0.62;
var TALK_EXIT = 0.38;
var TALK_HOLD_SEC = 2.5;
var MUSIC_HOLD_SEC = 3;
var EMA_TAU_SEC = 0.5;
var WINDOW_SEC = 1.2;
function createClassifier(options = {}) {
  const talkEnter = options.talkEnter ?? TALK_ENTER;
  const talkExit = options.talkExit ?? TALK_EXIT;
  const talkHoldSec = options.talkHoldSec ?? TALK_HOLD_SEC;
  const musicHoldSec = options.musicHoldSec ?? MUSIC_HOLD_SEC;
  const emaTauSec = options.emaTauSec ?? EMA_TAU_SEC;
  const windowSec = options.windowSec ?? WINDOW_SEC;
  let mode = options.initialMode ?? "music";
  let score = mode === "talk" ? 0.8 : 0.2;
  let pendingSec = 0;
  const frames = [];
  function snapshot(raw) {
    return { mode, score, raw, pendingSec };
  }
  function vote(raw, dt) {
    const tau = Math.max(1e-4, emaTauSec);
    const alpha = 1 - Math.exp(-Math.max(0, dt) / tau);
    score += alpha * (raw - score);
    if (mode === "music") {
      if (score >= talkEnter) pendingSec += dt;
      else pendingSec = 0;
      if (pendingSec >= talkHoldSec) {
        mode = "talk";
        pendingSec = 0;
      }
    } else if (score <= talkExit) {
      pendingSec += dt;
      if (pendingSec >= musicHoldSec) {
        mode = "music";
        pendingSec = 0;
      }
    } else {
      pendingSec = 0;
    }
    return snapshot(raw);
  }
  return {
    get mode() {
      return mode;
    },
    reset(next) {
      mode = next;
      score = next === "talk" ? 0.8 : 0.2;
      pendingSec = 0;
      frames.length = 0;
    },
    /** Test seam: feed a score that the feature stage already decided. */
    pushScore(raw, dt) {
      return vote(raw, dt);
    },
    push(mag, sampleRate, dt, fftSize) {
      const features = frameFeatures(mag, sampleRate, fftSize);
      frames.push({ ...features, dt });
      let span = 0;
      let cut = 0;
      for (let i = frames.length - 1; i >= 0; i--) {
        span += frames[i].dt;
        if (span >= windowSec) {
          cut = i;
          break;
        }
      }
      if (cut > 0) frames.splice(0, cut);
      const stats = summarize(frames);
      if (stats.energyMean < 1e-6) return snapshot(score);
      return vote(talkScore(stats), dt);
    }
  };
}

// src/audio/autoEq/presets.ts
var PRESETS = {
  music: { lowDb: 3.5, lowHz: 110, midDb: 2, midHz: 2800, midQ: 0.9, highDb: 2.5, highHz: 9e3, trimDb: -2 },
  talk: { lowDb: -7, lowHz: 140, midDb: 4.5, midHz: 3e3, midQ: 1, highDb: 1.5, highHz: 8e3, trimDb: -1.5 },
  classical: { lowDb: 1.5, lowHz: 90, midDb: -2, midHz: 2500, midQ: 0.8, highDb: 1, highHz: 1e4, trimDb: -1 },
  acoustic: { lowDb: 2, lowHz: 100, midDb: -1, midHz: 450, midQ: 0.8, highDb: 0.5, highHz: 8e3, trimDb: -1 },
  off: { lowDb: 0, lowHz: 110, midDb: 0, midHz: 1e3, midQ: 0.7, highDb: 0, highHz: 8e3, trimDb: 0 }
};
function genreFamily(genre) {
  const text = (genre || "").trim().toLowerCase();
  if (!text) return "music";
  if (/classic|클래식/.test(text)) return "classical";
  if (/국악|jazz|재즈|acoustic/.test(text)) return "acoustic";
  if (/news|뉴스|talk|토크|시사|교통|traffic|education|교육|spoken/.test(text)) return "talk";
  return "music";
}
function initialModeForGenre(genre) {
  return genreFamily(genre) === "talk" ? "talk" : "music";
}
function presetFor(mode, genre) {
  if (mode === "off") return "off";
  if (mode === "talk") return "talk";
  const family = genreFamily(genre);
  if (family === "classical") return "classical";
  if (family === "acoustic") return "acoustic";
  return "music";
}
function dbToGain(db) {
  return Math.pow(10, db / 20);
}
var PRESET_LABEL = {
  music: "\uD31D \uBD80\uC2A4\uD2B8",
  talk: "\uB9D0\uC18C\uB9AC \uB610\uB837",
  classical: "\uD074\uB798\uC2DD \uC640\uC774\uB4DC",
  acoustic: "AM \uBCF4\uC815",
  off: "\uC6D0\uC74C \uADF8\uB300\uB85C"
};
var PRESET_GAINS = {
  music: [3.5, -1, 0.5, 2, 2.5],
  talk: [-7, -3.5, 2, 4.5, 1.5],
  classical: [1.5, 0, -2, 1, 1],
  acoustic: [2, -1, 0, 0.5, 0.5],
  off: [0, 0, 0, 0, 0]
};

// src/audio/autoEq/support.ts
var UNSUPPORTED_NOTICE = "\uC544\uC774\uD3F0\xB7\uC544\uC774\uD328\uB4DC\uC5D0\uC11C\uB294 EQ\uB97C \uC4F8 \uC218 \uC5C6\uC5B4\uC694. \uBC29\uC1A1\uC740 \uADF8\uB300\uB85C \uB4E4\uC744 \uC218 \uC788\uC5B4\uC694.";
var SILENCE_NOTICE = "EQ \uC801\uC6A9 \uBD88\uAC00";
var IOS_SHEET = "\uC544\uC774\uD3F0\xB7\uC544\uC774\uD328\uB4DC\uC758 \uBAA8\uB4E0 \uBE0C\uB77C\uC6B0\uC800\uB294 Safari \uC5D4\uC9C4\uC744 \uC368\uC694. \uD654\uBA74\uC744 \uAEBC\uB3C4 \uBC29\uC1A1\uC774 \uB04A\uAE30\uC9C0 \uC54A\uB3C4\uB85D EQ\uB97C \uAEBC\uB450\uC5C8\uC5B4\uC694. EQ\uB294 PC\uB098 \uC548\uB4DC\uB85C\uC774\uB4DC\uC5D0\uC11C \uC4F8 \uC218 \uC788\uC5B4\uC694.";
function readEnv(env) {
  const nav = typeof navigator !== "undefined" ? navigator : void 0;
  return {
    userAgent: env?.userAgent ?? nav?.userAgent ?? "",
    platform: env?.platform ?? nav?.platform ?? "",
    maxTouchPoints: env?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0
  };
}
function isIosDevice(env) {
  const { userAgent, platform, maxTouchPoints } = readEnv(env);
  return /iPhone|iPad|iPod/i.test(userAgent) || platform === "MacIntel" && maxTouchPoints > 1;
}
function isUnsupportedEnvironment(env) {
  if (isIosDevice(env)) return true;
  if (env?.hasAudioContext === false) return true;
  if (env?.hasAudioContext !== true && typeof window !== "undefined") {
    const w = window;
    if (typeof w.AudioContext !== "function" && typeof w.webkitAudioContext !== "function") return true;
  }
  return false;
}

// src/audio/autoEq/attach.ts
var CROSSFADE_SEC = 0.4;
var SILENCE_SEC = 3;
var ANALYSIS_HZ = 25;
var BAND_COUNT = 8;
var BAND_EDGES = [40, 100, 200, 400, 800, 1600, 3200, 6400, 14e3];
function audioCtor() {
  if (typeof window === "undefined") return null;
  const w = window;
  return w.AudioContext || w.webkitAudioContext || null;
}
function inert(notice, fault) {
  const state = {
    supported: false,
    control: "off",
    mode: "off",
    preset: "off",
    notice,
    fault,
    score: 0
  };
  return {
    setManual() {
    },
    setAuto() {
    },
    setGenre() {
    },
    getBands: () => Array(BAND_COUNT).fill(0),
    getState: () => ({ ...state }),
    subscribe() {
      return () => {
      };
    },
    destroy() {
    }
  };
}
function attach(media, audioContext) {
  if (isUnsupportedEnvironment()) return inert(UNSUPPORTED_NOTICE, "unsupported");
  const Ctx = audioCtor();
  const created = audioContext ?? (Ctx ? new Ctx() : null);
  if (!created) return inert(UNSUPPORTED_NOTICE, "unsupported");
  const ctx = created;
  let source;
  try {
    source = ctx.createMediaElementSource(media);
  } catch {
    return inert(UNSUPPORTED_NOTICE, "unsupported");
  }
  const low = ctx.createBiquadFilter();
  low.type = "lowshelf";
  const mid = ctx.createBiquadFilter();
  mid.type = "peaking";
  const high = ctx.createBiquadFilter();
  high.type = "highshelf";
  const trim = ctx.createGain();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  analyser.minDecibels = -90;
  analyser.maxDecibels = -10;
  source.connect(analyser);
  source.connect(low);
  low.connect(mid);
  mid.connect(high);
  high.connect(trim);
  trim.connect(ctx.destination);
  const classifier = createClassifier();
  const listeners = /* @__PURE__ */ new Set();
  const freq = new Float32Array(analyser.frequencyBinCount);
  const time = new Float32Array(analyser.fftSize);
  const mag = new Float32Array(analyser.frequencyBinCount);
  const shown = new Float32Array(BAND_COUNT);
  let control = "auto";
  let genre;
  let destroyed = false;
  let heard = false;
  let silentFor = 0;
  let suspendedFor = 0;
  let lastMediaTime = media.currentTime;
  let lastTick = typeof performance !== "undefined" ? performance.now() : Date.now();
  let primed = false;
  function detected() {
    return classifier.mode;
  }
  function mode() {
    if (control === "off") return "off";
    if (control === "talk") return "talk";
    if (control === "auto") return detected();
    return "music";
  }
  function preset() {
    if (control === "off") return "off";
    if (control === "talk" || control === "music" || control === "classical" || control === "acoustic") return control;
    return presetFor(detected(), genre);
  }
  function state() {
    return {
      supported: true,
      control,
      mode: mode(),
      preset: preset(),
      notice: null,
      fault: null,
      score: 0
    };
  }
  let current = state();
  function publish() {
    const next = state();
    const same = next.mode === current.mode && next.control === current.control && next.preset === current.preset && next.notice === current.notice && next.fault === current.fault;
    current = next;
    if (same) return;
    for (const listener of listeners) listener({ ...current });
  }
  function ramp(param, value, now, immediate) {
    param.cancelScheduledValues(now);
    if (immediate) {
      param.setValueAtTime(value, now);
      return;
    }
    const from = Number.isFinite(param.value) ? param.value : value;
    param.setValueAtTime(from, now);
    param.linearRampToValueAtTime(value, now + CROSSFADE_SEC);
  }
  function apply(name, immediate) {
    const curve = PRESETS[name];
    const now = ctx.currentTime;
    ramp(low.gain, curve.lowDb, now, immediate);
    ramp(low.frequency, curve.lowHz, now, immediate);
    ramp(mid.gain, curve.midDb, now, immediate);
    ramp(mid.frequency, curve.midHz, now, immediate);
    ramp(mid.Q, curve.midQ, now, immediate);
    ramp(high.gain, curve.highDb, now, immediate);
    ramp(high.frequency, curve.highHz, now, immediate);
    ramp(trim.gain, dbToGain(curve.trimDb), now, immediate);
    primed = true;
  }
  apply(preset(), true);
  function finishSilence() {
    if (destroyed) return;
    destroyed = true;
    window.clearInterval(timer);
    try {
      source.disconnect();
      trim.disconnect();
    } catch {
    }
    current = {
      supported: false,
      control: "off",
      mode: "off",
      preset: "off",
      notice: SILENCE_NOTICE,
      fault: "silence",
      score: 0
    };
    for (const listener of listeners) listener({ ...current });
  }
  function tick() {
    if (destroyed) return;
    const nowMs = performance.now();
    const dt = Math.min(0.2, Math.max(0, (nowMs - lastTick) / 1e3));
    lastTick = nowMs;
    if (ctx.state !== "running") {
      void ctx.resume();
      if (!media.paused && media.readyState >= 2 && media.currentTime > 0) {
        suspendedFor += dt;
        if (suspendedFor >= SILENCE_SEC) finishSilence();
      }
      return;
    }
    suspendedFor = 0;
    if (media.paused || media.readyState < 2) return;
    const advanced = media.currentTime > lastMediaTime + 0.01;
    lastMediaTime = media.currentTime;
    if (!advanced) return;
    analyser.getFloatTimeDomainData(time);
    let peak = 0;
    for (let i = 0; i < time.length; i++) {
      const a = time[i] < 0 ? -time[i] : time[i];
      if (a > peak) peak = a;
    }
    if (!heard && peak < 1e-4) {
      silentFor += dt;
      if (silentFor >= SILENCE_SEC) finishSilence();
      return;
    }
    if (peak >= 1e-4) {
      heard = true;
      silentFor = 0;
    }
    analyser.getFloatFrequencyData(freq);
    for (let i = 0; i < freq.length; i++) {
      const db = freq[i];
      mag[i] = db <= -90 ? 0 : Math.pow(10, db / 20);
    }
    const before = classifier.mode;
    classifier.push(mag, ctx.sampleRate, dt, analyser.fftSize);
    if (control === "auto" && classifier.mode !== before) {
      apply(preset(), false);
      publish();
    }
  }
  const timer = window.setInterval(tick, Math.round(1e3 / ANALYSIS_HZ));
  function retarget(immediate = false) {
    apply(preset(), immediate || !primed);
    publish();
  }
  return {
    setManual(next) {
      if (destroyed) return;
      control = next;
      retarget(false);
    },
    setAuto() {
      if (destroyed) return;
      control = "auto";
      retarget(false);
    },
    setGenre(next) {
      if (destroyed) return;
      genre = next;
      classifier.reset(initialModeForGenre(next));
      retarget(!heard);
    },
    getBands() {
      if (destroyed) return Array(BAND_COUNT).fill(0);
      analyser.getFloatFrequencyData(freq);
      const binHz = ctx.sampleRate / analyser.fftSize;
      const levels = new Array(BAND_COUNT);
      for (let band = 0; band < BAND_COUNT; band++) {
        const lo = Math.max(1, Math.floor(BAND_EDGES[band] / binHz));
        const hi = Math.min(freq.length - 1, Math.ceil(BAND_EDGES[band + 1] / binHz));
        let peak = -90;
        for (let i = lo; i <= hi; i++) if (freq[i] > peak) peak = freq[i];
        const raw = Math.min(1, Math.max(0, (peak + 78) / 56));
        shown[band] = raw > shown[band] ? shown[band] * 0.35 + raw * 0.65 : shown[band] * 0.82 + raw * 0.18;
        levels[band] = Math.max(0, Math.min(7, Math.round(shown[band] * 7)));
      }
      return levels;
    },
    getState: () => ({ ...current }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.clearInterval(timer);
      try {
        source.disconnect();
        low.disconnect();
        mid.disconnect();
        high.disconnect();
        trim.disconnect();
        analyser.disconnect();
      } catch {
      }
    }
  };
}
export {
  ANALYSIS_HZ,
  BAND_COUNT,
  CROSSFADE_SEC,
  EMA_TAU_SEC,
  IOS_SHEET,
  MUSIC_HOLD_SEC,
  PRESETS,
  PRESET_GAINS,
  PRESET_LABEL,
  SILENCE_NOTICE,
  SILENCE_SEC,
  TALK_ENTER,
  TALK_EXIT,
  TALK_HOLD_SEC,
  UNSUPPORTED_NOTICE,
  attach,
  createClassifier,
  dbToGain,
  frameFeatures,
  genreFamily,
  initialModeForGenre,
  isIosDevice,
  isUnsupportedEnvironment,
  presetFor,
  summarize,
  talkScore
};
/*!
 * Pocket FM automatic EQ.
 * A future widget can import the built file: import { attach } from '/auto-eq.js'
 */
