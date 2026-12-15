export const UNSUPPORTED_NOTICE = '아이폰·아이패드에서는 EQ를 쓸 수 없어요. 방송은 그대로 들을 수 있어요.'
export const SILENCE_NOTICE = 'EQ 적용 불가'
export const IOS_SHEET =
  '아이폰·아이패드의 모든 브라우저는 Safari 엔진을 써요. 화면을 꺼도 방송이 끊기지 않도록 EQ를 꺼두었어요. EQ는 PC나 안드로이드에서 쓸 수 있어요.'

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

/** Every iOS browser is WebKit, including Chrome and Firefox on iPhone and iPad. */
export function isIosDevice(env?: UaEnv): boolean {
  const { userAgent, platform, maxTouchPoints } = readEnv(env)
  return /iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

/**
 * iOS never calls createMediaElementSource: WebKit bugs 180696 and 306493
 * silence HLS. Desktop Safari keeps EQ and falls back to the media proxy.
 */
export function isUnsupportedEnvironment(env?: UaEnv): boolean {
  if (isIosDevice(env)) return true
  if (env?.hasAudioContext === false) return true
  if (env?.hasAudioContext !== true && typeof window !== 'undefined') {
    const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }
    if (typeof w.AudioContext !== 'function' && typeof w.webkitAudioContext !== 'function') return true
  }
  return false
}
