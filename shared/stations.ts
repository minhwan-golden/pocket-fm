import type { Station } from './types.ts'

/** National and flagship stations. Stream URLs are resolved on the server at play time. */
export const CURATED: Station[] = [
  { id: 'kbs-1r', source: 'curated', name: 'KBS 1라디오', freq: '97.3', city: '서울', group: 'KBS', hls: true },
  { id: 'kbs-2r', source: 'curated', name: 'KBS 해피FM', freq: '106.1', city: '서울', group: 'KBS', hls: true },
  { id: 'kbs-3r', source: 'curated', name: 'KBS 3라디오', freq: 'AM 1134', city: '사랑의 소리', group: 'KBS', hls: true },
  { id: 'kbs-classic', source: 'curated', name: 'KBS 클래식FM', freq: '93.1', city: '서울', group: 'KBS', hls: true },
  { id: 'kbs-cool', source: 'curated', name: 'KBS 쿨FM', freq: '89.1', city: '서울', group: 'KBS', hls: true },
  { id: 'kbs-han', source: 'curated', name: 'KBS 한민족방송', freq: 'AM 972', city: '단파', group: 'KBS', hls: true },
  { id: 'mbc-sfm', source: 'curated', name: 'MBC 표준FM', freq: '95.9', city: '서울', group: 'MBC', hls: true },
  { id: 'mbc-fm4u', source: 'curated', name: 'MBC FM4U', freq: '91.9', city: '서울', group: 'MBC', hls: true },
  { id: 'mbc-all', source: 'curated', name: 'MBC 올댓뮤직', freq: '인터넷', city: '서울', group: 'MBC', hls: true },
  { id: 'sbs-power', source: 'curated', name: 'SBS 파워FM', freq: '107.7', city: '서울', group: 'SBS', hls: true },
  { id: 'sbs-love', source: 'curated', name: 'SBS 러브FM', freq: '103.5', city: '서울', group: 'SBS', hls: true },
  { id: 'sbs-dmb', source: 'curated', name: 'SBS 고릴라디오', freq: '인터넷', city: '서울', group: 'SBS', hls: true },
  { id: 'ebs-fm', source: 'curated', name: 'EBS FM', freq: '104.5', city: '서울', group: 'EBS', hls: true },
  { id: 'ebs-bandi', source: 'curated', name: 'EBS 반디', freq: '인터넷', city: '외국어', group: 'EBS', hls: true },
  { id: 'cbs-sfm', source: 'curated', name: 'CBS 표준FM', freq: '98.1', city: '서울', group: 'CBS', hls: true },
  { id: 'cbs-mfm', source: 'curated', name: 'CBS 음악FM', freq: '93.9', city: '서울', group: 'CBS', hls: true },
  { id: 'cbs-joy', source: 'curated', name: 'CBS JOY4U', freq: '인터넷', city: '서울', group: 'CBS', hls: true },
  { id: 'tbs-fm', source: 'curated', name: 'TBS FM', freq: '95.1', city: '서울', group: 'TBS', hls: true },
  { id: 'tbs-efm', source: 'curated', name: 'TBS eFM', freq: '101.3', city: '서울', group: 'TBS', hls: true },
  { id: 'tbn-gyeongin', source: 'curated', name: 'TBN 경인교통방송', freq: '100.5', city: '경인', group: '교통', hls: true },
  { id: 'ytn', source: 'curated', name: 'YTN 라디오', freq: '94.5', city: '서울', group: '뉴스', hls: true },
  { id: 'gugak', source: 'curated', name: '국악방송', freq: '99.1', city: '서울', group: '음악', hls: true },
]

export function freqLabel(freq?: string): string {
  if (!freq) return ''
  if (/^\d+(\.\d+)?$/.test(freq)) return `${freq} MHz`
  return freq
}
