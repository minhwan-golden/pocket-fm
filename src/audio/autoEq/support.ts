export const UNSUPPORTED_NOTICE = '이 브라우저(아이폰·사파리)에서는 EQ를 지원하지 않아요'
export const SILENCE_NOTICE = '소리를 분석하지 못해 EQ를 껐어요'

export type UaEnv = {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  hasAudioContext?: boolean
}

function readEnv(env?: UaEnv): Required<Pick<UaEnv, 'userAgent' | 'platform' | 'maxTouchPoints'>> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  return {
    userAgent: env?.userAgent ?? nav?.userAgent ?? '',
    platform: env?.platform ?? nav?.platform ?? '',
    maxTouchPoints: env?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0,
  }
}

/**
 * WebKit outputs silence from MediaElementAudioSourceNode for HLS
 * (WebKit bugs 180696 and 306493). Every iOS browser is WebKit, and so is
 * desktop Safari. Those never call createMediaElementSource.
 * A Mac with a touch screen is treated as an iPad, which also uses WebKit
 * when it requests the desktop site.
 */
export function isUnsupportedEnvironment(env?: UaEnv): boolean {
  const { userAgent, platform, maxTouchPoints } = readEnv(env)
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  const desktopSafari =
    /Safari/i.test(userAgent) &&
    /AppleWebKit/i.test(userAgent) &&
    !/Chrome|Chromium|CriOS|Edg|EdgiOS|OPR|OPiOS|SamsungBrowser|Android|Firefox|FxiOS/i.test(userAgent)
  if (ios || desktopSafari) return true
  if (env?.hasAudioContext === false) return true
  if (env?.hasAudioContext !== true && typeof window !== 'undefined') {
    const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }
    if (typeof w.AudioContext !== 'function' && typeof w.webkitAudioContext !== 'function') return true
  }
  return false
}
