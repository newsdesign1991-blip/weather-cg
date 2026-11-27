# 작업 안내 (AI 공용 — Claude·GPT 등)

이 앱(날씨 CG 메이커)은 2026-10-08부터 **기능별 파일로 나뉘어 있다.** 먼저 [`MODULES.md`](MODULES.md)를 읽을 것.

처음 이 앱을 맡았다면 [`DEVELOPMENT.md`](DEVELOPMENT.md)(개발 이야기 — 앱이 하는 일·연대기·개발 방식·함정)부터 읽고 오면 아래 규칙이 쉽게 읽힌다.

- 로직은 `js/*.js`(49개), 스타일은 `css/*.css`(16개)에 있다. `index.html`은 head 인라인·마크업·데이터 스크립트와 태그뿐이다.
  `index.html`에서 함수 본문을 찾지 말고 `grep -nE "^(async )?function 이름\b|^(const|let) 이름\b" js/*.js`로 찾는다.
- `<script>`/`<link>` 태그 순서 변경, `defer`/`async`/`type="module"` 추가 금지. 순서 = 로드 순서 = 덮어쓰기 우선순위.
  기존 파일의 순서는 바꾸지 않는다(테스트가 고정 목록과 비교한다). 새 파일은 사이에 끼워 넣기만 하고, 그때 MODULES.md 표에 행을 하나 넣는다.
- **지도 종류**: `S.style` = 지도 도형 키, 장면 설정 카드 = `MAP_CARDS`(js/map-build.js — 데이터별, `cardOf(S.style)`). 데이터 섹션은 자기 지도에서만(`secModeHidden`) — 다른 구분으로 옮겨 칠하지 않는다(MODULES.md 7-1).
  공공데이터포털 자료(생활기상·미세먼지)의 주소·오퍼레이션·응답 이름은 `js/data-maps.js`의 `DATA_API` 한 곳에만.
  요청은 데스크톱 메인 프로세스(`desktop/data-fetch.js` — 연결 재사용·늦은 새 연결엔 하나 더, 2026-10-10)가 먼저, 못 쓰면 헬퍼 `/api/kma`. 포털은 새 연결 첫 요청의 약 1/3을 30초 넘게 붙잡으니 요청마다 새 연결로 바꾸지 말 것(MODULES.md 7-1·10장). 키는 개인 설정(`wcg_datakey`) 우선, 없으면 데스크톱 비공개 `desktop/private/data-go.key`(Git 제외)를 쓴다. 키 값은 코드·문서·프로젝트·로그에 넣지 말 것.
  기상청(특보·태풍·통보문)도 같다 — 내장 헬퍼 `/api/kma`가 같은 받기(`createDataFetcher`)로 연결 재사용·늦으면 1.5·3·6초에 하나 더·5xx면 한 번 더(요청 하나에 최대 4번, 처음부터 20초 전체 한도 — 2026-10-12, MODULES.md 10장 '기상청 받기'). apihub가 가끔 요청 하나를 30초 붙잡으니 urllib 흉내 한 번(옛 길)으로 되돌리지 말 것.
  머리 `X-WCG-Kma: hedge`(앱이 자기 '한 번 더'를 끄는 표시)는 빠른 길을 실제로 탈 때만 붙인다 — 프록시 PC·옛 길 응답에 붙이면 아무도 다시 안 보낸다.
  데이터 지도 도형 `region-map-data.js`는 손으로 고치지 말고 `node tools/build-data-maps.cjs --src=<원본 data 폴더>`로 다시 굽는다.
- **같은 이름 함수를 두 파일에 만들지 말 것.** 최상위 `let/const/class`·`var`도 파일 사이에 겹치면 안 된다. 예약 이름(`top` `location` `window` `document` `wcgDesktop` `_per` `_mas` 등)·window 내장 이름도 금지.
- 각 js 파일 머리 2줄(`/* [모듈] js/이름.js — 설명 */` + `'use strict';`)과 css 머리 1줄을 지우지 않는다.
- **호이스팅은 파일을 넘지 못한다.** 로드 때 바로 실행되는 새 최상위 코드(리스너 등록·즉시 실행·`const x = f()`·`typeof f`)와
  부팅 뒤를 가정한 setTimeout·rAF는 `js/boot.js`(마지막 파일)에 두거나, 쓰는 이름이 모두 앞 파일에 있는 곳에 둔다.
  boot.js가 아닌 파일의 최상위에서 `dispatchEvent`·`click()`·`focus()`·`queueMicrotask`·`MutationObserver`도 금지(로드 실패 가드가 치명 오류로 본다).
  최상위 리스너 등록문을 다른 파일로 옮기지 않는다(같은 이벤트의 실행 순서가 바뀐다).
- **태풍 지도 배경 '가벼운 지도 (WebGL · 시험)'**(10-10, `data-bm="gl"` — `js/gl-basemap.js`): MapLibre GL(`vendor/maplibre-gl/`, 저장소에 파일로 — CDN 금지)이 OpenFreeMap 벡터 타일을 아트보드 뒤 캔버스에 그린다. **'Mapbox 실시간 타일'(`data-bm="mapbox"`)도 2026-10-12부터 같은 엔진**(넣어 둔 주소의 그림 타일 — `glbMbxSrc`, 옛 SVG `<image>` 타일 길은 없앰 — 되살리지 말 것). 두 배경은 `glbMode()`로 가른다. 다른 3모드(파란·밝은/어두운 위성)의 코드 길과 섞지 않는다 — 이 엔진 판정은 `glbShowing()`·복제본 `#bgMapT[data-glb]`로만. 지도를 그림으로 굽는 곳(svgToImage·svgBlob·previewPng)을 새로 만들면 `glbInlineClone`도 부른다(MODULES.md 3장 6번·10장). 위성 사진 출처는 개인 Mapbox 주소(`wcg_mapbox_url`) 우선, 없으면 데스크톱 비공개 `desktop/private/mapbox.token`(공개용 pk. 토큰, Git 제외 — invoke `wcg:mapbox-token`)으로 기본 스타일. 토큰 값은 코드·문서·로그·시험에 넣지 말 것(시험은 가짜 `WCG_TEST_MAPBOX_TOKEN`).
- **`<select>`는 공용 드롭다운**(`js/dropdown.js`·`css/dropdown.css`)이 덮는다 — 원래 select는 숨긴 채 값·옵션·change의 원천이다.
  코드는 하던 대로 `select.value`·`innerHTML`·`onchange`를 쓰면 칸이 따라간다. 새 select를 만들어도 boot.js 관찰자가 붙인다(시스템 드롭다운을 다시 보이게 하지 말 것).
- css 안 상대 경로는 css/ 기준(`url('../FontNew/…')`), js 안 경로는 문서 기준(`'FontNew/…'`). 경로는 늘 상대 경로(`/…` 금지).
- 테스트·스크립트에서 앱 코드를 잘라 쓸 때는 `index.html`을 직접 읽지 말고 `tools/app-source.cjs`를 쓴다
  (`appSource(path.join(__dirname, '..', 'index.html'))` → 분할 전 한 파일과 같은 텍스트). 근무표의 app-source.cjs와 다르니 서로 복사하지 않는다.
- 고친 뒤(배포 전 필수 3단계): `node tools/stamp-version.cjs`(?v= 갱신) → `node --test tests/*.test.cjs desktop/test/*.test.cjs`
  → `node desktop/test/boot-check.cjs . --wait=9000`이 `"ok": true`. 테스트는 정적 검사라 못 보는 로드 오류가 있다(MODULES.md 2장 규칙 3) —
  boot-check를 못 돌리는 환경(Electron 없음·GitHub 웹)이면 **배포(main push)하지 말고** 브랜치로 올려 사람에게 넘긴다. 데스크톱 개발판은 hot reload가 없다(Ctrl+R).
- **웹판은 2026-10-09부터 막혀 있다**(index.html head 첫 스크립트 — 데스크톱 앱·로컬 개발만 동작, MODULES.md 7장). 앞으로는 데스크톱 설치판으로 배포한다.
- **현재는 데스크톱 앱만 개발한다.** 평소에는 수정·검증·로컬 기록까지만. 사용자가 명시적으로 요청하지 않으면 GitHub push·웹 배포 준비·설치판 배포를 하지 않는다.
  로컬 커밋은 경로를 적어서(`-A` 금지), `index.html`·`js/`·`css/`를 한 커밋에 함께. 설치판 제작을 요청받으면 비공개 키 파일도 로컬 빌드에 포함하되 Git 추적에는 넣지 않는다.
  설치판은 `node tools/build-installer.cjs`(커밋을 굽는다 — 판은 `desktop/package.json` version, 키·ffmpeg는 빌드가 담음) → `node tools/check-installed.cjs <폴더>`가 `"ok": true` (MODULES.md 10장 '설치판 만들기').
  설치 파일의 겉은 우리 설치 창(2026-10-13 — `tools/installer/setup-ui/`, .NET Framework 4 WPF가 NSIS 설치 파일을 품음)이다. 인자에 `/S`가 있으면 창 없이 받은 인자를 그대로 NSIS에 넘기고 종료 코드도 그대로 — 자동 업데이트 인자를 바꾸지 말 것(MODULES.md 10장 '설치 창').
  appId·제품 이름 '날씨 CG'·설치 폴더 이름은 바꾸지 않는다(바꾸면 기존 설치판 위에 안 올라가고, 사용자 데이터 폴더가 바뀐다). 빌드 도구는 저장소 밖에 — `desktop\node_modules`에 설치하지 않는다.
  **앱 업데이트 — 사용자 상시 승인(2026-10-12)**: 버전을 올려 설치판을 만들 때는 판 올려 커밋 → 굽기 → 필수 검사·패키지 점검 → `node tools/publish-update.cjs --setup=<검증한 설치 파일> --note="바뀐 점"…`까지 매번 마무리한다. 지정 업데이트 폴더 `R:\[F]_Util\WNS\Ver`에 설치 파일과 `latest.json`·업데이트 내역을 게시하고, 원격 파일의 버전·크기·sha256까지 재확인해야 배포 완료다. 별도로 재승인받지 않는다. 연결·권한 문제면 게시 미완료라고 알리고 로컬 파일만 만든 것을 배포 완료로 말하지 않는다. `--force` 재게시·판 내리기와 사용자 앱의 실제 설치/재시작은 이 승인에 포함되지 않는다. 일반 코드 수정마다 임의로 버전을 올리라는 뜻은 아니다. 앱(`desktop/updater.js`·`js/app-update.js`)이 `latest.json`을 보고 알린다(MODULES.md 10장 '앱 업데이트').
  설정(렌치) 메뉴 = '앱 업데이트'(지금 판·새 판 바뀐 점·[업데이트하기]·업데이트 내역·이전 판으로 되돌리기 — `latest.json`의 `history`와 업데이트 폴더에 남은 옛 설치 파일 5개). 새 판이면 렌치가 깜빡인다.
  업데이트·되돌리기 중에는 **진행 창**(2026-10-13 — `desktop/update-ui/`, .NET Framework 4 WPF `WeatherCG-Update.exe`, 설치판 `desktop\helper\`에 빌드가 `tools/build-update-ui.cjs`로 구워 넣음)이
  앱이 꺼진 뒤에도 단계(닫기·확인·설치·새 판 실행)를 보여 주고 새 판을 직접 켠다. 그 창은 C# 5 문법만(윈도 기본 csc), XAML 은 `XamlReader`로 읽는다(`x:Class`·이벤트 이름 금지). 창이 없거나 못 띄우면 예전처럼 조용한 설치(MODULES.md 10장 '업데이트 진행 창').
  '배치'·'설정 옮기기' 묶음은 메뉴에서만 숨겼다(`hidden` — 버튼 id·연결은 지우지 말 것).
  설치·업데이트 시험은 설치 시험판(`--installtest`, 새 판은 `--version=`)과 임시 폴더(`WCG_UPDATE_DIR`·`publish-update --dir=`)로만 — 실제 `Ver` 폴더·사용자 설치판·그 데이터는 건드리지 않는다(`desktop/test/update-e2e-check.cjs`).
  '모든 사용자'(관리자 확인) 길(`update-e2e-check.cjs --per-machine`)은 사람이 옆에서 관리자 확인 [예]를 눌러 줄 때만 돌린다 — AI 혼자 관리자 확인 창을 띄우지 않는다.
- 디버그 eval·콘솔은 `(() => { … })()`로 감싸고 앱 전역(`S` `sel` `mode` …)에 대입하지 않는다(자동 저장으로 실제 작업에 남는다).
- 헬퍼(기능 확장팩) 동작을 바꿀 때:
  - Python 헬퍼 **원본은 저장소 밖 `R:\[F]_Util\WNS\_src\helper.py`**다. 저장소의 `tools/wns-helper/helper.py`는 2026-07 옛 사본이니 고치지 않는다.
  - 원본을 고치면 데스크톱 내장 헬퍼 `desktop/wns/`(server.js·ae-jsx.js)도 함께 고친다 → `py desktop/test/make_golden.py`(원본에서 정답 재생성)
    → `node --test desktop/test/ae-jsx.golden.test.cjs desktop/test/server.test.cjs` 통과.
  - 버전 4곳을 함께 올린다: `helper.py`의 `HELPER_VER`, `desktop/main.js`·`desktop/wns/server.js`의 `HELPER_VER`, `js/export-video.js`의 `HELPER_VER_MIN`.
  - AE 스펙에 새 필드를 더할 때(20261008 규칙): 옛 헬퍼는 모르는 필드를 무시하므로 **옛 필드를 계속 채우고 새 필드는 무시돼도 안전하게**(이미지 크기·자리가 바뀌는 것만 `/ping` 버전으로 게이트 — `AE_EXT_VER`).
    헬퍼는 새 필드를 `_xnum`·`_ease2`·`_prog` 같은 '예외 없는 읽기'로만 읽고, 새 JSX 도우미는 `_need`로 쓰일 때만 넣는다(새 필드 없는 스펙 출력은 바이트 그대로 —
    `desktop/test/golden-legacy.test.cjs`). 새 필드마다 `desktop/test/ae-specs/`에 있음·없음·경계값 스펙을 더하고, 화면과 같은지는 `tests/ae-ease-match.test.cjs`(AE 흉내 = 앱 함수).
    그다음 `py -m PyInstaller`로 웹판 헬퍼를 다시 빌드한다.
  - `R:`에 접근할 수 없는 환경이면 헬퍼를 바꾸지 않는다.
- `docs/superpowers/`(plans·specs)는 **분할 전(2026-07) 기록**이다. 거기 나오는 `index.html:줄번호`, `fs.readFileSync('index.html')` 테스트,
  `git add index.html`만 하기를 따르지 말 것 — 지금 규칙은 이 문서와 MODULES.md.
- 공개 저장소다 — 문서·코드 주석에 비밀번호·API 키를 쓰지 않는다.
