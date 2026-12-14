# 포켓FM 웹앱 리디자인 SPEC — "클리어 젤리 Y2K" (모바일 퍼스트)

작성: 노을(디자인) · 대상 저장소: `minhwan-golden/pocket-fm` (main @ 819f262, 읽기 전용 확인) · 푸시/PR 없음

## 0. 파일
| 경로 | 내용 |
|---|---|
| `mockups/01_list.png` | 방송 목록 + 미니 플레이어 (390×844 @2x) |
| `mockups/02_player.png` | 재생 화면 (다이얼, LCD, 컨트롤, 볼륨, 자동 EQ 배지) |
| `mockups/03_eq.png` | 자동 EQ: 시트(맥락) + 배지 상태 4종 + 프리셋 곡선 4종 |
| `mockups/04_safari.png` | Safari 미지원 안내: A 배너 / B 시트 |
| `mockups/05_desktop.png` | 데스크톱 3단(1440×900 @2x) |
| `mockups/06_states.png` | 로딩 · 빈 즐겨찾기 · 목록 오류 · 재생 오류 |
| `mockups/overview.png` | 모바일 5화면 한눈에 (@1.5x) · `mockups/frames/*.png` 개별 프레임 |
| `tokens.css` | 디자인 토큰 (루트 사본, 폰트 경로 `html/fonts/`). 원본: `html/tokens.css` |
| `html/components.css` | 컴포넌트 CSS (`.pf-*`), 그대로 가져다 쓰거나 값 참고 |
| `html/*.html`, `html/frames/*.html` | 목업 소스(실제 HTML/CSS). `build_html.py`가 생성, `render.sh`가 PNG 렌더 |
| `html/mock.css` | 목업 전용(가짜 상태바·보드). **제품에 넣지 말 것** |
| `html/fonts/` | Pretendard(OFL), Galmuri(OFL), Fredoka(OFL) |

## 1. 디자인 방향
기존의 어두운 "2004년 MP3 플레이어(검정 몸체 + 초록 액정 + 클릭 휠)"를 버리고, 승인된 **Y2K 투명 플라스틱 위젯**과 같은 세계로 갑니다. 밝은 파스텔 오로라 배경 위에 반투명 유리 카드, 짙은 남색 외곽선, 통통한 "젤리" 버튼(아래쪽 입술 그림자로 눌리는 느낌), 크롬 재생 노브를 쓰고, 주파수·방송명 같은 정보는 위젯 LCD처럼 연녹색 액정 + Galmuri 픽셀 글꼴로 보여줍니다. 본문은 Pretendard로 깔끔하게. 포인트 색은 분홍 하나(위젯의 FM 알약), 나머지는 파랑 계열 + 남색 잉크.

핵심 모티프 3개 (모든 화면에 반복): ① 남색 2px 외곽선 + 아래 3px "입술" 그림자 ② 연녹색 LCD 칩/패널 ③ 위젯의 튜닝 다이얼(88–108 MHz 링 + 분홍 마커).

## 2. 디자인 토큰 (`tokens.css`)
### 색
| 토큰 | Hex | 용도 |
|---|---|---|
| `--pf-blue-50/100/200` | #EEF5FF / #DCEBFF / #BCD9FF | 카드 하이라이트, 눌림 바탕 |
| `--pf-blue-300` | #8EC5FF | 플라스틱 밝은 면, 오로라 |
| `--pf-blue-400` | #6AA6F5 | 선택 칩, 다이얼 하단 |
| `--pf-blue-500` | #4680E8 | 다이얼/몸체 깊은 면 |
| `--pf-navy-700` | #243A80 | **외곽선**, 아이콘/글리프 (위젯과 동일) |
| `--pf-navy-600` | #3A57A8 | 젤리 "입술" 그림자 |
| `--pf-navy-900` | #1B2A5E | 본문 글자 (배경 대비 12:1) |
| `--pf-text-2` | #4A5F9A | 보조 글자 (대비 4.8~5.6:1, AA) |
| `--pf-text-3` | #7D8DB8 | 힌트/비활성 전용 (3:1, 본문 금지) |
| `--pf-pink-400` | #F078BE | **유일한 포인트**: 재생 중, 즐겨찾기, 토글 on, EQ |
| `--pf-pink-300/200` | #FFB0DC / #FFD3EA | 눌린 탭, 분홍 젤리, 알림 바탕 |
| `--pf-pink-600` | #C0307F | 작은 분홍 글자(ON AIR) |
| `--pf-lcd-hi/lo/ink` | #BED6C1 / #A3BFA9 / #1F3558 | LCD 면과 LCD 글자 (6.2~8:1) |
| `--pf-danger / -bg` | #E8457E / #FFE3EE | 오류 전용 |
| `--pf-bg` | 165° #D9EAFF → #E9DDFB → #FFE1F0 | 앱 배경 (+ `.pf-app::before` 오로라 3개) |
| `--pf-glass` / `-strong` | rgba(255,255,255,.58 / .78) | 유리 카드 / 미니플레이어·시트 |
| `--pf-scrim` | rgba(27,42,94,.38) | 시트 뒤 어두움(+blur 3px) |

방송 배지(스티커) 색은 방송사 그룹별 hue 변수 `--h` (KBS 205, MBC 330, SBS 270, EBS 175, CBS 25, TBS 150). 로고가 아니라 **2글자 모노그램 스티커**(기존 `mark()`와 같은 규칙). `station.favicon`이 있으면 이미지로 대체, 없으면 모노그램.

### 타이포
| 이름 | 글꼴 | 크기/행간 | 굵기 | 쓰임 |
|---|---|---|---|---|
| logo | Fredoka | 24/28 (+0.06em) | 700 | 워드마크 `POCKET`+`FM` 알약 (원본) |
| title | Pretendard | 26/32 | 700 | 화면 제목(즐겨찾기 등) |
| h2 | Pretendard | 20/26 | 700 | 시트 제목 |
| body-lg | Pretendard | 16/22 | 700 | 방송 이름 |
| body | Pretendard | 14/20 | 500–600 | 본문, 칩, 버튼 |
| caption | Pretendard | 12/16 | 500–600 | 메타, 탭 라벨(11/14) |
| lcd-xl | Galmuri14 | 28/32 (=14×2) | 400 | 플레이어 방송명 |
| lcd-md | Galmuri14 | 14/20 | 400 | 주파수·상태 줄 |
| lcd-sm | Galmuri11 | 11/16 | 400 | LCD 칩, 볼륨 값, 탭 외 보조 |
Galmuri는 **11/14의 정수배 크기만** 쓰고 `-webkit-font-smoothing: none`을 유지(기존 코드가 이미 이렇게 함). 한국어 UI 전반은 Pretendard, LCD 안에서만 Galmuri.

### 간격 / 반경 / 그림자 / 블러
- 간격(4px 그리드): 4·8·12·16·20·24·32·40. 화면 좌우 거터 20px. 터치 영역 최소 44px.
- 반경: xs 8 · sm 12 · md 18 · lg 24 · xl 32 · pill 999.
- 그림자: `--pf-sh-card`(0 6 18 rgba(60,90,190,.16)), `--pf-sh-float`(0 12 32 …28), 젤리 `0 3px 0 #3A57A8` + 광택 inset, LCD 안쪽 `inset 0 3 6 rgba(20,36,60,.38)`.
- 블러: 유리 18px(+saturate 1.5), 탭바 22px, 시트 스크림 3px.
- 외곽선: 주요 컨트롤 2–2.5px `--pf-navy-700`, 보조 카드 1.5px 흰색 + 헤어라인.
### 브레이크포인트
| 이름 | 폭 | 레이아웃 |
|---|---|---|
| mobile | < 640 | 단일 컬럼, 하단 탭바 + 미니 플레이어, 플레이어는 전체 화면 |
| tablet | 640–1023 | 목록 2열 그리드, 하단 탭바 유지, 플레이어는 우측 시트(폭 400) |
| desktop | ≥ 1024 | 3단: 사이드 248 / 목록(2열) / 고정 플레이어 400 (`.pf-desk`) |
| wide | ≥ 1440 | 콘텐츠 가운데 정렬, 사이드·플레이어 폭 고정 |

## 3. 컴포넌트 스펙
공통: 눌림 = `translateY(3px)` + 그림자 제거(120ms, `--pf-ease` 오버슈트). 포커스 = 3px `--pf-pink-400` 링(`outline-offset:2px`). 비활성 = 40% 불투명.

| 컴포넌트 (클래스) | 크기 | 상태/세부 |
|---|---|---|
| **방송 카드** `.pf-station` | 높이 72, 반경 24, 패딩 0 12 0 10, 카드 간격 8 | 기본: 유리. `.is-playing`: 2.5px 남색 외곽선 + 푸른 그라데이션 + 3px 입술 + `.pf-bars`(4막대) + 재생 버튼이 분홍 일시정지. 눌림: scale .985. 구성: 배지 52 · 이름(16/22 말줄임) · `.pf-lcdchip`(주파수) · 도시 · 하트 36 · 재생 40 |
| **LCD 칩** `.pf-lcdchip` | 높이 22, 반경 7, 패딩 0 8 | 기본 연녹색 / `.is-pink`(켜짐·EQ) / `.is-off`(회청색, 비활성). 주파수가 없으면 `station.freq`(장르 태그)나 `city`를 그대로 넣음 |
| **방송 배지** `.pf-badge` | 52(카드) · 46(미니, 원형) · 112(다이얼, 원형) | 그라데이션 스티커 + 2px 남색 외곽선 + 상단 광택. 재생 중 다이얼 배지 광택이 8초 회전 |
| **젤리 버튼** `.pf-jelly` | 44(기본) · 36(`.is-sm`) · 원형 `.is-circle` | `.is-pink`(강조) · 눌림 `.is-pressed`. 아이콘 22px stroke 2.4 |
| **미니 플레이어** `.pf-mini` | 높이 66, 좌우 12, 탭바 위 8 (bottom 92), 반경 pill | 배지 46 · 이름 15/20 · 막대+주파수+`EQ` 칩(자동 EQ 켜짐일 때) · 재생/일시정지 48 크롬 · 다음 40. 탭하면 플레이어로 확장 |
| **탭바** `.pf-tabbar` | 높이 84(= 50 + 홈바 34) | 방송 · 검색 · 즐겨찾기 · 더보기(최근/취침/설정). 선택: 분홍 알약 아이콘 52×30 + 남색 외곽선 |
| **튜닝 다이얼** `.pf-dial` | 272(모바일) · 244(데스크톱) | SVG 링: 88–108 MHz 눈금, 분홍 마커(현재 주파수 각도 = −130° + (f−88)/20×260°), 가운데 방송 배지. `station.freq`가 숫자가 아니면 마커 숨김 |
| **LCD 패널** `.pf-player-lcd` | 높이 98, 반경 18, 좌우 20 | 1줄 방송명(Galmuri 28, 길면 마퀴) · 2줄 `주파수 도시` + 신호 4칸 · 3줄 상태(재생 중/주파수 맞추는 중…/신호 없음)와 `주소 n/m` |
| **재생 컨트롤** `.pf-controls` | 즐겨찾기 44 · 이전 56 · **재생 88(크롬 노브)** · 다음 56 · 목록 44, 간격 14 | 크롬 노브 = 위젯의 금속 노브. 눌림 5px 내려감 |
| **볼륨** `.pf-vol` | 슬라이더 높이 14, 썸 28, 값 LCD 칩 | 채움 그라데이션 파랑→분홍. **iOS는 `audio.volume`이 읽기 전용이라 슬라이더 숨기고 "기기 볼륨 사용" 안내** (README에도 있는 제약) |
| **자동 EQ 배지** `.pf-eq` | 높이 68, 반경 24, 좌우 20 | 5막대 미니 비주얼(밴드 이득) · "자동 EQ"+`켜짐` 칩 · 프리셋 이름 LCD 칩 · 토글 52×30. 상태 4가지: 켜짐 / 꺼짐(막대 평평, "원음 그대로") / 분석 중(스켈레톤 + "방송 분석 중…") / 적용 불가("이 방송에서는 쓸 수 없어요", 토글 45% 불투명). 탭 → EQ 시트 |
| **EQ 시트** `.pf-sheet` | 높이 약 560, 반경 32 상단 | 제목+토글 · LCD "적용 중 ▸ 프리셋 / 장르·코덱" · 곡선(5밴드 60Hz·250·1k·4k·12k, ±6dB 범위) · 프리셋 2×2(자동 선택은 분홍 + `AUTO` 칩) · 설명 · 닫기 |
| **Safari 배너** `.pf-notice` | 좌우 20, 패딩 12, 반경 24 | 앱바 아래 고정(스크롤 안 됨). 아이콘 44 · 제목 15/20 · 본문 13/19 · [주소 복사] [다시 보지 않기] · 우상단 ✕ 32(터치 영역 44로 확장) |
| **Safari 시트** `.pf-sheet` + `.pf-hero-ico` | 아이콘 84 · 버튼 52/48 | 제목 "Chrome이나 Edge로 열어 보세요" · 설명 3줄 · URL LCD · [주소 복사하기] · [그래도 Safari로 계속 볼게요] · "다시 보지 않기" |
| **스켈레톤** `.pf-skel .pf-sk` | 카드와 동일 크기 | 1.4s 시머. 로딩 문구는 섹션 헤더에 "국내 방송을 불러오는 중…" |
| **빈/오류** `.pf-state` | 일러스트 160×140 | 빈 즐겨찾기: 점선 하트 라디오 + "방송 둘러보기". 목록 오류: 분홍 오류 카드 + "다시 불러오기". 재생 오류: LCD "신호 없음", 분홍 알림 줄, "다음 주소로 시도" |

### Safari 안내 동작 제안
- 첫 방문(Safari 판별 시)에 **배너(A)** 표시, 배너의 "자세히" 또는 ✕ 옆 영역을 누르면 **시트(B)**. "다시 보지 않기"는 `localStorage`(`pocketfm.v1.safariDismissed`)에 저장. ✕는 이번 세션만 닫기.
- "주소 복사" = `navigator.clipboard.writeText(location.origin)` → 버튼 라벨이 1.5초간 "복사했어요 ✓".
- 문구는 비난조 없이 "아직 지원하지 않아요". 최종 사유 문구(어떤 기능이 안 되는지)는 별빛/달빛 확인 후 확정 — 목업은 "자동 EQ 포함 모든 기능"이라고 가정함.

## 4. 모션
- 눌림: 120ms, 오버슈트 이징 `cubic-bezier(.2,.9,.3,1.2)`. 토글 노브 220ms 이동.
- 재생 중: `.pf-bars` 900ms 반복, `ON AIR` 점 1.4s 깜박, 다이얼 배지 광택 8s 회전, 마커는 주파수 변경 시 300ms 이동(방송 전환 때 링 위를 "튜닝"하며 미끄러짐).
- 시트: 아래에서 올라옴 280ms ease-out, 스크림 페이드 200ms. 배너: 위에서 내려오며 높이 접힘 220ms.
- 로딩: 스켈레톤 시머 1.4s. `prefers-reduced-motion`이면 막대·깜박임·회전·시머 모두 정지(CSS에 포함).

## 5. 기존 코드와의 매핑 (현재 main 기준 확인한 사실)
스택: React 19 + Vite 8 + TypeScript, Express 서버(`server/`), `hls.js`, Galmuri(`npm galmuri`), 단일 `src/styles.css`(546줄), 라우터 없음.

| 현재 | 리디자인 |
|---|---|
| `src/ui/Device.tsx` — `Screen` 스택(`now/menu/stations/search/favorites/recent/sleep/settings`)을 휠 입력으로 조작 | 같은 `Screen` 상태를 **탭/시트**로 노출: 방송=`stations`, 검색=`search`, 즐겨찾기=`favorites`, 더보기=`menu`(최근 `recent`, 취침 `sleep`, 설정 `settings`), 플레이어=`now`. `now`가 아닐 때 `player.state.station`이 있으면 미니 플레이어 표시. 키보드 핸들러/`step()`/`activate()`는 데스크톱 접근성용으로 유지 가능 |
| `src/ui/Wheel.tsx` + `.wheel/.cap/.hub/.vols` | 삭제. 컨트롤은 `.pf-controls`(재생=`player.toggle()`, 이전/다음=`player.skip(∓1)`, 볼륨=`player.bumpVolume()`→ 슬라이더는 `setVolume(0..1)`) |
| `src/ui/Lcd.tsx` — `Lcd`/`ListScreen`/`NowPlaying`/`Marquee`/`Badge`/`Signal`/`Battery` | `ListScreen`→`.pf-station` 목록, `NowPlaying`→플레이어 화면, `Marquee`는 `.pf-l1`에 그대로 재사용, `Badge`(favicon 실패 시 `mark()` 폴백)는 `.pf-badge`, `Signal`은 `.pf-sig`. `Battery`/시계/`PF-2004` 모델명은 제거 |
| `.stage/.device/.screw/.grill/.bezel/.lcd/.lcd-scan` | `.pf-app`(+오로라) / `.pf-lcd` |
| `.row(.on)` `.head` `.note` | `.pf-station(.is-playing)` `.pf-sechead` `.pf-state` |
| `.chip(.on)`, `.search-box`, `.modes` (이름/장르/국가) | 검색 탭: 상단 `.pf-search` + 모드 칩 3개(`.pf-chip`) |
| `.soft button`(♡ 담기/방송/다음 주소) | ♡ → 컨트롤 줄 왼쪽, "방송 목록" → 오른쪽, "다음 주소" → `.pf-quick` 줄, `주소 n/m`은 LCD 3줄 |
| `.volume-toast`, `Zz` 취침 표시 | 볼륨은 상시 슬라이더로 대체, 취침은 플레이어 우상단 `Zz mm:ss` 젤리 칩 + 퀵 줄 "취침 예약" |
| `:root --lcd --ink …`, `font-family: Galmuri11`(전체) | `tokens.css`의 `--pf-*`로 교체. **전역 폰트를 Pretendard로**, Galmuri는 `.pf-lcd`/`.pf-lcdchip`에만. 현재 `-webkit-font-smoothing:none`이 `:root`에 걸려 있어 한글 본문이 거칠어지므로 LCD 요소로 옮길 것 |
| `index.html`/`manifest.webmanifest` `theme-color #141516`, `background_color #141516` | 밝은 배경에 맞춰 `#D9EAFF`(theme) / `#E9DDFB`(background)로 교체. 아이콘(`public/icons`, `scripts/make-icons.ts`)도 새 워드마크/젤리 스타일로 다시 생성 필요 |
| 폰트 로딩: `@font-face` Galmuri11을 `node_modules`에서 import | Galmuri14 woff2 추가(`galmuri/dist/Galmuri14.woff2`), Pretendard는 `pretendard` npm(`dist/web/static/woff2/…`) 사용 권장 |

### 알아둘 데이터 사실
- `Station`: `id, source('curated'|'browser'), name, freq?, city?, group?, favicon?, codec?, hls?`. 큐레이트 22개(그룹: KBS/MBC/SBS/EBS/CBS/TBS/TBN(교통)/YTN(뉴스)/국악(음악)). **그룹 칩은 `group` 값으로 필터** (`즐겨찾기` 칩은 `player.favorites`).
- 라디오 브라우저 방송은 `freq` = **첫 태그(장르 문자열)**, `city` = 국가명, `group` = '라디오 브라우저'. 따라서 LCD 칩에는 "89.1 MHz"만 오지 않고 "pop" 같은 문자열도 옴 → 칩은 어떤 문자열도 받아야 하고, 다이얼 마커는 숫자일 때만.
- `PlayerSnapshot.status`: `idle/resolving/buffering/playing/paused/error` → LCD 3줄 문구와 ON AIR/OFF AIR, 재생 버튼 상태에 1:1 매핑(`STATUS` 표 재사용). `error`는 `state.error` 문구 사용("전파가 약하거나 주소가 막혀 있어요").
- 로딩/오류는 `Device`의 `krLoading`/`krError`/`krMore`(+`retry-kr`, `more-kr` 액션)에 이미 있음 → 스켈레톤·오류 카드에 연결하면 됨. 빈 즐겨찾기/최근 문구도 `buildRows()`에 있음.
- 저장: `localStorage` `pocketfm.v1.{favorites,recent,volume,click,last}`. 새 키 제안: `pocketfm.v1.autoEq`(on/off), `pocketfm.v1.safariDismissed`.

### 자동 EQ — 구현된 `AutoEqState`

엔진 스냅샷의 `eq`는 `src/audio/autoEq`가 만든 상태다. 화면은 이 값을 배지 네 가지(켜짐 / 꺼짐 / 분석 중 / 적용 불가)와 LCD 문구로 바꾼다.

```ts
type AutoEqState = {
  supported: boolean
  control: 'auto' | 'music' | 'talk' | 'classical' | 'acoustic' | 'off'
  mode: 'music' | 'talk' | 'off'          // LCD: 음악 / 토크. iOS는 "EQ 미지원", 무음은 "EQ 적용 불가"
  preset: 'music' | 'talk' | 'classical' | 'acoustic' | 'off'
  notice: string | null
  fault: 'silence' | 'unsupported' | null
  score: number
}
```

표시 이름 (`PRESET_LABEL`): music 팝 부스트, talk 말소리 또렷, classical 클래식 와이드, acoustic AM 보정, off 원음 그대로. 곡선 5점(`PRESET_GAINS`)은 60Hz · 250 · 1k · 4k · 12k.

CORS로 읽히지 않는 스트림은 서명된 `/api/media`로 넘어간다. 그래도 분석기가 무음이면 `fault: 'silence'`이고 LCD는 **EQ 적용 불가**, 재생은 미디어 요소로 되돌린다. iOS(아이폰·아이패드·아이패드OS, 모든 브라우저)는 `createMediaElementSource`를 부르지 않는다. 데스크톱 Safari는 EQ를 유지하고, 필요하면 같은 프록시로 떨어진다. `toStation()`은 `tags`와 `bitrate`를 그대로 둔다.

## 6. 접근성 · 기타
- 대비: 본문 12:1, 보조 글자 ≥4.7:1, LCD 글자 6~8:1. 선택 칩은 남색 글자(밝은 파랑 위, 8:1 이상). 힌트 색(`--pf-text-3`)은 장식/비활성 외 금지.
- 터치: 모든 주요 버튼 ≥ 44px(작은 `.is-sm` 36px은 반드시 주변 패딩으로 44 히트영역 확보).
- 하트·재생·즐겨찾기 등 아이콘 버튼은 `aria-label` 필수(목업에 한국어 라벨 포함). `aria-live="polite"`는 기존 Marquee 유지.
- 안전 영역: 상단 `env(safe-area-inset-top)`, 탭바 하단 `env(safe-area-inset-bottom)` (목업은 47/34px 가정).
- `backdrop-filter`는 미지원 브라우저에서 `--pf-glass-strong` 단색으로 폴백.
- 아이콘: 24px 뷰박스, stroke 2.2–2.4 둥근 끝(자체 제작, `build_html.py`의 `ICONS`). 방송사 로고/상표 없음, 워드마크는 원본 "POCKET FM".

## 7. 구현 순서 제안
1. `tokens.css` + 폰트 교체, `.pf-app` 배경. 2. 탭바 + 목록(`.pf-station`) + 미니 플레이어. 3. 플레이어(다이얼/LCD/컨트롤/볼륨). 4. 로딩/빈/오류 상태. 5. Safari 배너·시트. 6. 자동 EQ(엔진 쪽 작업과 함께). 7. 데스크톱 3단(`@media (min-width:1024px)`).
