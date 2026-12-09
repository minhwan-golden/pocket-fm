export const COUNTRY_KO: Record<string, string> = {
  KR: '한국',
  US: '미국',
  JP: '일본',
  GB: '영국',
  DE: '독일',
  FR: '프랑스',
  CN: '중국',
  TW: '대만',
  AU: '호주',
  CA: '캐나다',
  RU: '러시아',
  IT: '이탈리아',
  ES: '스페인',
  BR: '브라질',
  NL: '네덜란드',
  SE: '스웨덴',
  NO: '노르웨이',
  FI: '핀란드',
  PL: '폴란드',
  IN: '인도',
  TH: '태국',
  VN: '베트남',
  MX: '멕시코',
  AR: '아르헨티나',
  AT: '오스트리아',
  CH: '스위스',
  BE: '벨기에',
  PT: '포르투갈',
  NZ: '뉴질랜드',
  HK: '홍콩',
  SG: '싱가포르',
  ID: '인도네시아',
  PH: '필리핀',
  IE: '아일랜드',
  DK: '덴마크',
  CZ: '체코',
  HU: '헝가리',
  TR: '튀르키예',
  UA: '우크라이나',
  GR: '그리스',
  ZA: '남아프리카',
}

export const NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(COUNTRY_KO).map(([code, name]) => [name, code]),
)

NAME_TO_CODE['대한민국'] = 'KR'
NAME_TO_CODE['영국'] = 'GB'
NAME_TO_CODE['미국'] = 'US'

export function countryLabel(code?: string, fallback?: string): string {
  if (code && COUNTRY_KO[code.toUpperCase()]) return COUNTRY_KO[code.toUpperCase()]
  return fallback || code || ''
}
