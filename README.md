# 포켓FM

휴대폰에서 듣는 한국 인터넷 라디오입니다. 화면은 2000년대 MP3 플레이어(초창기 아이팟·아이리버 시절)처럼 생겼고, 액정 메뉴와 클릭 휠, 재생·이전·다음·볼륨 버튼으로 조작합니다. 목록은 눌러서 바로 고를 수도 있습니다. 홈 화면에 추가하면 앱처럼 켜집니다.

## 필요한 것

- Node.js 20 이상

## 로컬에서 실행

```bash
npm install
npm run dev
```

브라우저에서 [http://localhost:5173](http://localhost:5173) 을 엽니다. 개발 서버는 화면을 5173에서, 방송 주소 API를 8787에서 띄우고 둘을 연결합니다.

## 빌드해서 한 프로세스로 실행

```bash
npm run build
npm start
```

기본 포트는 8787입니다. 다른 포트를 쓰려면 `PORT=3000 npm start`처럼 지정합니다. 이 프로세스가 웹 화면과 `/api`를 함께 제공합니다.

## 배포

Docker로 그대로 띄울 수 있습니다.

```bash
docker build -t pocket-fm .
docker run -p 8787:8787 pocket-fm
```

Railway, Render, Fly.io처럼 Node를 실행하는 호스팅이라면 빌드 명령은 `npm run build`, 시작 명령은 `npm start`입니다. 앞단에 HTTPS를 붙이세요. 휴대폰의 홈 화면 추가와 혼합 콘텐츠(아래) 모두 HTTPS에서 자연스럽습니다.

환경 변수:

| 이름 | 설명 |
| --- | --- |
| `PORT` | 수신 포트. 기본 8787 |
| `STREAM_SECRET` | HTTP 스트림을 중계할 때 URL 서명에 쓰는 비밀. 없으면 프로세스가 시작될 때 임의로 만듭니다. 재시작하면 예전 중계 주소는 무효가 됩니다. |

## 방송은 어떻게 주소를 받나

KBS, MBC, SBS는 스트림 주소에 만료되는 토큰을 붙입니다. 그래서 주소를 코드에 박아 두지 않고, 재생을 누르는 순간 각 방송사 API에서 새 주소를 받습니다. 재생이 실패하거나 토큰이 만료되면 같은 API를 다시 호출합니다. 액정 아래의 **다음 주소**는 같은 응답에 들어 있는 다른 미러로 바꿉니다.

| 방송 | 재생할 때 호출하는 주소 |
| --- | --- |
| KBS 1라디오·해피FM·3라디오·클래식FM·쿨FM·한민족 | `https://cfpwwwapi.kbs.co.kr/api/v1/landing/live/channel_code/{코드}` 의 `channel_item[].service_url`. 라디오 미러를 먼저 씁니다. |
| MBC 표준FM·FM4U·올댓뮤직 | `https://sminiplay.imbc.com/aacplay.ashx?agent=webapp&channel=sfm\|mfm\|chm` 본문이 곧 주소입니다. 이 API는 브라우저 CORS가 없어 서버에서 부릅니다. |
| SBS 파워FM·러브FM·고릴라디오 | `https://apis.sbs.co.kr/play-api/1.0/livestream/{마운트}/{채널}?protocol=hls&ssl=Y` |
| EBS FM | 온에어 페이지에서 `liveotu.ebs.co.kr` 주소를 찾고, 없으면 `ebsonair.ebs.co.kr` 공개 재생목록을 씁니다. |
| EBS 반디, CBS, TBS, TBN 경인교통방송, YTN, 국악방송 | 공개 HTTPS HLS 주소. 실패하면 같은 주소를 다시 요청합니다. |

그 밖의 방송은 [Radio Browser](https://api.radio-browser.info)입니다. 국내 목록은 `countrycode=KR`이고, 검색은 이름·장르(태그)·국가입니다. 토큰이 금방 죽는 KBS·SBS 본사 항목은 라디오 브라우저 목록에서 빼 두고, 위의 공식 주소로만 재생합니다.

지역 KBS를 더 넣으려면 `server/resolve.ts`의 `kbs('코드')`에 본사 코드를 지역 접두와 합치면 됩니다. 예를 들어 부산 1라디오는 `10_21`입니다.

2026-12-09에 위 22개 채널은 모두 서버에서 플레이리스트와 오디오를 확인했고, 크롬에서 실제로 소리가 나오기 시작하는 것까지 확인했습니다. 라디오 브라우저의 Big B Radio(K-pop)도 재생됐습니다.

이번에 연결하지 못한 방송:

- **CPBC 가톨릭평화방송** — `https://apis.cpbc.co.kr/play-api/2.0/onair/channel/radio` 가 빈 `mediasource`만 돌려줘서 스트림 주소를 얻지 못했습니다.
- **BBS 불교방송** — 이전에 알려진 `bbslive.clouducs.com` 재생목록이 404입니다.

## HTTP와 HTTPS

스트림은 `url_resolved`를 우선하고, 그중에서 `https://`를 먼저 고릅니다. 주요 방송은 HTTPS HLS라서 브라우저는 CDN에 직접 접속합니다. 페이지가 HTTPS인데 스트림만 HTTP이면 브라우저가 막으므로, 그때만 이 서버의 `/api/media`가 대신 받아 줍니다. 중계 주소는 이 서버가 서명한 것만 허용합니다. 호스트는 DNS로 풀고, 사설망·루프백·링크 로컬·CGNAT·메타데이터 주소(IPv4-mapped/호환 IPv6와 점 없는 숫자 표기 포함)면 거절한 뒤, 확인된 IP로만 연결합니다. 리다이렉트는 직접 따라가며 매 홉을 다시 검사합니다. 응답은 오디오·MPEG-TS·HLS 재생목록만 통과하고 `X-Content-Type-Options: nosniff`를 붙입니다. 클라이언트가 끊으면 업스트림도 끊고, `/api/media`와 `/api/resolve`는 IP당 횟수·동시 연결을 제한합니다. 로컬 개발(`http://localhost`)에서는 HTTP 스트림도 직접 재생합니다.

## 쓰는 법

액정은 국내 방송 목록으로 시작합니다. KBS·MBC·SBS가 위에 있고, 그 아래 라디오 브라우저의 다른 국내 방송이 이어집니다.

- **메뉴**: 한 단계 뒤로. 맨 앞 화면에서는 메뉴를 엽니다.
- **이전 / 다음**: 지금 목록의 이전·다음 방송.
- **재생 / 멈춤**: 재생과 일시정지.
- **선택** 또는 목록을 직접 누르기: 그 항목 실행.
- 휠을 돌리면 목록 커서가 움직입니다.
- **VOL − / VOL ＋**: 음량. 액정에 잠깐 막대가 나옵니다.
- **♡ 담기**: 즐겨찾기. 브라우저 `localStorage`에 남아서 새로고침 후에도 있습니다.
- **다음 주소**: 다른 미러를 시도하고, 더 없으면 주소를 다시 받습니다.
- **취침 예약**: 15·30·60·90분. 끝부분에 소리가 줄어들다 멈춥니다.
- **설정 → 버튼음**: 클릭음. 기본은 꺼짐입니다.

잠금 화면과 알림의 재생·일시정지·이전·다음은 Media Session API로 연결됩니다. 오디오 요소를 써서 화면이 꺼져도 브라우저가 허용하는 동안 재생이 이어집니다. 아이폰은 음량이 시스템 볼륨을 따르고, 백그라운드 재생은 iOS 정책에 좌우됩니다.

## 홈 화면에 추가

프로덕션 빌드에는 매니페스트와 서비스 워커가 들어 있습니다. 서비스 워커는 화면 껍데기만 저장하고 `/api`와 오디오는 저장하지 않습니다.

- 안드로이드 크롬: 메뉴 → 홈 화면에 추가 또는 앱 설치
- 아이폰 사파리: 공유 → 홈 화면에 추가

## 글꼴

액정 글꼴은 [Galmuri](https://github.com/quiple/galmuri)이며 SIL Open Font License 1.1입니다. 전문은 `public/OFL-galmuri.txt`에 있습니다.

## 개발용 명령

```bash
npm test              # 주소 정렬, 서명, SSRF·콘텐츠 타입·중단·속도 제한
npm run check:streams # 주요 방송 주소를 다시 받아 ffprobe로 확인
```
