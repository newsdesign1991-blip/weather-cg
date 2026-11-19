// 기온으로 색칠(js/temp-load.js, 11-18): 해설 지도 색상표·최근 발표 고르기·아침 최저/낮 최고 이름·시군 빈 조각 채우기·시도 평균·받은 글 판정·배선
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appSource } = require('../tools/app-source.cjs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const src = read('js/temp-load.js');

// parseFct(js/bulletin.js)·fctZoneOf 만 빌려 순수 함수들을 돌린다
const bul = read('js/bulletin.js');
const parseFctSrc = bul.slice(bul.indexOf('function parseFct('), bul.indexOf('// 기온은 어느 쪽을 볼지'));
const ZONES = { '11Z00001': null, '11B10101': '서울/서울', '11G00201': '제주/제주시', '11G00401': '제주/서귀포시', '11F20501': '광주/광주', '11F20601': '전남/목포시', '11E00101': '경북/울릉군', '11E00102': '경북/울릉군' };
const ctx = { fctZoneOf: (id) => ZONES[id] || null, Math, Date, Number, Object, Array, String, Set, Map, parseInt, Infinity, btoa, atob };
vm.createContext(ctx);
vm.runInContext(parseFctSrc + '\n' + src.slice(0, src.indexOf('// ── 화면 ──')) + '\nthis.api = { TA_KMA, TA_KMA_MIN, TA_KMA_MAX, taKmaColor, taLatest, taOptions, taZoneValues, taFillZones, taSidoValues, parseFct, TA_GNX, TA_GNY, taGridXY, taGridParse, taGridEnc, taGridDec, taGridField, taGridAt, taGridTm };', ctx);
const A = ctx.api;
const row = (reg, fc, ef, ta) => `${reg} ${fc} ${ef} A02  1 109 2 lan********* 이혜란     NW 1 N  ${ta}  60 DB03    1 "구름많음"`;
const HEAD = '#START7777\n# REG_ID TM_FC        TM_EF        MOD NE STN C MAN_ID       MAN_FC     W1 T W2  TA  ST SKY  PREP WF\n';

test('색상표 = 해설 지도 [색상표] 31칸(-10~20℃, 1℃) — 0℃ 남색·10℃ 초록·20℃ 빨강, 범위 밖은 끝 색', () => {
  assert.equal(A.TA_KMA.length, 31); assert.equal(A.TA_KMA_MIN, -10); assert.equal(A.TA_KMA_MAX, 20);
  assert.equal(A.taKmaColor(-10), '#F1F1F1'); assert.equal(A.taKmaColor(0), '#000390'); assert.equal(A.taKmaColor(10), '#028102'); assert.equal(A.taKmaColor(20), '#BF0202');
  assert.equal(A.taKmaColor(-15), '#F1F1F1'); assert.equal(A.taKmaColor(33), '#BF0202');
  assert.equal(new Set(A.TA_KMA).size, 31, '칸마다 다른 색');
});

test('가장 최근 발표만, -99(지난 시간)는 빼고 — 00시 = 아침 최저, 12시 = 낮 최고, 이름은 오늘 기준 내일·모레', () => {
  const t = HEAD + [row('11B10101', '202611180500', '202611190000', 2), row('11B10101', '202611181700', '202611181200', -99),
    row('11B10101', '202611181700', '202611190000', -3), row('11B10101', '202611181700', '202611191200', 4), row('11B10101', '202611181700', '202611200000', -5),
    row('11B10101', '202611181700', '202611201200', 3)].join('\n');
  const l = A.taLatest(A.parseFct(t));
  assert.equal(l.fc, '202611181700'); assert.equal(l.rows.length, 5);
  const o = A.taOptions(l.rows, '20261118');
  assert.deepEqual(JSON.parse(JSON.stringify(o.map((x) => x.label))), ['내일(19일) 아침 최저', '내일(19일) 낮 최고', '모레(20일) 아침 최저', '모레(20일) 낮 최고']);
  assert.deepEqual(JSON.parse(JSON.stringify(o.map((x) => x.max))), [false, true, false, true]);
  assert.equal(A.taOptions(l.rows, '20261119')[0].label, '오늘(19일) 아침 최저', '자정 넘어 열면 오늘');
});

test('조각 값 = 그 조각 도시들의 평균(울릉 둘), 지도에 없는 예보구역은 뺀다', () => {
  const rows = A.parseFct(HEAD + [row('11E00101', '202611181700', '202611200000', 1), row('11E00102', '202611181700', '202611200000', 4), row('11Z99999', '202611181700', '202611200000', 9)].join('\n'));
  assert.deepEqual({ ...A.taZoneValues(rows, '202611200000') }, { '경북/울릉군': 3 });
});

test('시군 지도: 서울 4권역·제주시 동서북부는 이름 앞부분 같은 예보 조각 값, 제주도산지는 같은 시도 가장 가까운 조각 값', () => {
  const ids = ['서울/서울서북권', '서울/서울동남권', '제주/제주시북부', '제주/서귀포시남부', '제주/제주도산지', '전남/목포시'];
  const near = (id, cand) => (id === '제주/제주도산지' ? cand.find((c) => c === '제주/서귀포시남부') : cand[0]);
  const r = A.taFillZones({ '서울/서울': -3, '제주/제주시': 6, '제주/서귀포시': 8, '전남/목포시': 2 }, ids, near);
  assert.deepEqual({ ...r.vals }, { '서울/서울서북권': -3, '서울/서울동남권': -3, '제주/제주시북부': 6, '제주/서귀포시남부': 8, '제주/제주도산지': 8, '전남/목포시': 2 });
  assert.equal(r.filled, 5);
});

test('시도 지도: 시도 평균, 광주는 전남에 합친다', () => {
  assert.deepEqual({ ...A.taSidoValues({ '광주/광주': 1, '전남/목포시': 4, '서울/서울': -3 }, ['서울', '전남']) }, { 전남: 3, 서울: -3 });
});

test('받은 글 판정 — 머리만 = 없음, 인증키·횟수 오류 글, TA 칸 없음 = 형식 오류', () => {
  const c2 = { fctZoneOf: () => null };
  vm.createContext(c2);
  vm.runInContext(parseFctSrc + '\n' + src.slice(0, src.indexOf('// ── 화면 ──')) + '\n' + src.slice(src.indexOf('// 받은 글 →'), src.indexOf('const taYmd')) + '\nthis.r = taReadText;', c2);
  assert.equal(c2.r('').kind, 'empty');
  assert.equal(c2.r(HEAD).kind, 'none');
  assert.equal(c2.r('{"result":{"status":401,"message":"유효한 인증키가 아닙니다."}}').kind, 'key');
  assert.equal(c2.r('{"result":{"status":429,"message":"호출 한도 초과"}}').kind, 'quota');
  assert.equal(c2.r('#START7777\n# REG_ID TM_FC TM_EF WF\n11B10101 202611181700 202611190000 "맑음"').kind, 'format');
  assert.equal(c2.r(HEAD + row('11B10101', '202611181700', '202611190000', -3)).kind, 'ok');
});

test('배선·흐름: 불러오기는 헬퍼 /api/kma 로 fctLand(지난 24시간), 사이드바 물결 · 칠하기는 작업창 물결 · 새 작업이면 비움 · 제목 자동 문구', () => {
  const w = read('js/wiring.js');
  assert.match(w, /\$\('#taLoad'\)\.onclick = \(e\) => fetchTemp\(e\);/);
  assert.match(w, /\$\('#taPaint'\)\.onclick = \(\) => taPaintGo\(\);/);
  assert.match(src, /return mapDrop\(taPaintPick, '#taPaint'\);/, '칠하기는 작업창 물결');
  assert.match(src, /fetch\(WNS_HELPER \+ '\/api\/kma\?u=' \+ encodeURIComponent\(apiUrl\('fctLand', \{ TM1: taYmdHm\(from\), TM2: taYmdHm\(now\) \}\)\)\)/);
  assert.match(src, /const shot = await panelDropShot\([^\n]+'#taLoad'\);\n\s+if \(stale\(\)\) return null;\n\s+showTaResult\(\{ kind: 'busy' \}\);/);
  assert.match(read('js/forecast-panel.js'), /taReset\(true\);/);
  assert.match(src, /autoTitleTexts\(it\.max \? '낮 최고기온' : '아침 최저기온', '단위 : ℃'\)/);
  const b = read('js/bulletin.js');
  const re = new RegExp(b.match(/const AUTO_TITLE_RE = \/(.+)\/;/)[1]), ru = new RegExp(b.match(/const AUTO_UNIT_RE = \/(.+)\/i;/)[1], 'i');
  for (const t of ['예상 강수량', '아침 최저기온', '낮 최고기온']) assert.ok(re.test(t), t);
  for (const u of ['단위 : mm', '단위 : ℃']) assert.ok(ru.test(u), u);
  const h = appSource(path.join(root, 'index.html'));
  for (const id of ['taLoad', 'taResult', 'taPickRow', 'taPick', 'taPaint', 'taInfo', 'taGridOn', 'taGridRow', 'taGridClear']) assert.match(h, new RegExp(`id="${id}"`));
});

test('5km 격자 — 경위도 → 기상청 격자 번호(서울 60·127, 부산 98·76, 제주 53·38, 강릉 92·131)', () => {
  const at = (lon, lat) => A.taGridXY(lon, lat).map((v) => Math.round(v));
  assert.deepEqual([...at(126.978, 37.5665)], [60, 127]);
  assert.deepEqual([...at(129.075, 35.1796)], [98, 76]);
  assert.deepEqual([...at(126.5312, 33.4996)], [53, 38]);
  assert.deepEqual([...at(128.8761, 37.7519)], [92, 132]);
  assert.equal(A.TA_GNX * A.TA_GNY, 37697);
});

test('5km 격자 — 받은 글 읽기(칸 수 = 149×253, -99 = 바다) · 작업 파일 글로 바꿨다 되돌려도 같다 · 칸 수가 다르면 null', () => {
  const vals = Array.from({ length: 37697 }, (_, i) => (i % 7 === 0 ? '-99.00' : String((i % 50) - 25) + '.00'));
  const t = vals.map((v, i) => ' ' + v + ',' + (i % 10 === 9 ? ' \n' : '')).join('');
  const a = A.taGridParse(t);
  assert.equal(a.length, 37697); assert.equal(a[0], -128); assert.equal(a[1], -24); assert.equal(a[48], 23);
  const s = A.taGridEnc(a), b = A.taGridDec(s);
  assert.equal(typeof s, 'string'); assert.ok(s.length < 52000, '약 50KB');
  assert.ok(Array.from(a).every((v, i) => v === b[i]));
  assert.equal(A.taGridParse('{"result":{"status":403,"message":"활용신청이 필요한 API 입니다."}}'), null);
  assert.equal(A.taGridParse(vals.slice(1).join(',')), null);
  assert.equal(A.taGridDec('깨진글'), null);
});

test('5km 격자 — 바다 칸은 이웃 육지 평균으로 두 겹 채우고, 값은 네 칸 겹선형(빈 칸 빼고)', () => {
  const a = new Int8Array(37697).fill(-128);
  const W = A.TA_GNX, put = (x, y, v) => { a[(y - 1) * W + (x - 1)] = v; };
  put(10, 10, 2); put(11, 10, 4); put(10, 11, 6); put(11, 11, 8);
  const f = A.taGridField(a, 2);
  assert.equal(A.taGridAt(f, 10.5, 10.5), 5, '네 칸 가운데 = 평균');
  assert.equal(A.taGridAt(f, 10, 10), 2, '칸 위 = 그 값');
  assert.equal(A.taGridAt(f, 10.25, 10), 2.5);
  assert.ok(Number.isFinite(A.taGridAt(f, 8, 10)), '두 칸 떨어진 바다도 채움');
  assert.ok(Number.isNaN(A.taGridAt(f, 4, 4)), '멀리 바다는 빈 채로');
  const f0 = A.taGridField(a, 0);
  assert.equal(A.taGridAt(f0, 11.5, 10), 4, '한쪽이 비면 있는 칸 값으로');
});

test('5km 격자 — 고른 기온 → 같은 발표의 격자 요청(아침 최저 = TMN 06시, 낮 최고 = TMX 15시)', () => {
  assert.deepEqual({ ...A.taGridTm('202611181700', { ef: '202611200000', max: false }) }, { tmfc: '2026111817', tmef: '2026112006', vars: 'TMN' });
  assert.deepEqual({ ...A.taGridTm('202611190500', { ef: '202611191200', max: true }) }, { tmfc: '2026111905', tmef: '2026111915', vars: 'TMX' });
});

test('5km 격자 — 받은 글 판정: 활용신청 안 됨·인증키·빈 응답·형식', () => {
  const c3 = { fctZoneOf: () => null, btoa, atob };
  vm.createContext(c3);
  vm.runInContext(parseFctSrc + '\n' + src.slice(0, src.indexOf('// ── 화면 ──')) + '\n' + src.slice(src.indexOf('// 받은 글 →'), src.indexOf('const taYmd')) + '\nthis.r = taGridRead;', c3);
  assert.equal(c3.r('').kind, 'empty');
  assert.equal(c3.r('{"result":{"status":403,"message":"활용신청이 필요한 API 입니다. 활용신청 후 다시 시도해 주십시오."}}').kind, 'apply');
  assert.equal(c3.r('{"result":{"status":401,"message":"유효한 인증키가 아닙니다."}}').kind, 'key');
  assert.equal(c3.r('1, 2, 3').kind, 'format');
  assert.equal(c3.r(Array(37697).fill('-99.00').join(',')).kind, 'none');
  const ok = c3.r(Array(37697).fill('3.00').join(','));
  assert.equal(ok.kind, 'ok'); assert.equal(ok.n, 37697);
});

test('5km 격자 — 연결: 주소(fctGrid)·renderFills 끝에서 그리기·다른 칠은 격자 지움·애니·AE 레이어·추출에서 빠지는 이름표', () => {
  assert.match(read('js/warnings-apply.js'), /fctGrid: API_SITE \+ 'api\/typ01\/cgi-bin\/url\/nph-dfs_shrt_grd\?tmfc=\{FC\}&tmef=\{EF\}&vars=\{VAR\}&authKey=\{KEY\}'/);
  assert.match(src, /gfFetchOne\(tm\.vars, tm\.tmfc, tm\.tmef\)/, '기온도 격자 받기·다시 받기·캐시는 grid-load 공용');
  assert.match(read('js/grid-load.js'), /apiUrl\('fctGrid', \{ FC: fc, EF: ef, VAR: vars \}\)/);
  assert.match(read('js/map-render.js'), /renderTaGrid\(\);/);
  for (const f of ['js/bulletin.js', 'js/forecast-panel.js', 'js/wiring.js']) assert.match(read(f), /delete S\.taGrid;/, f);
  assert.match(src, /class: 'brushLayer taGrid'/, '브러쉬처럼 바탕·경계선 추출에선 빠진다');
  assert.match(read('js/anim.js'), /querySelectorAll\('image\.taGrid'\)\) im\.setAttribute\('opacity'/);
  const ae = read('js/ae-export.js');
  assert.match(ae, /async function aeTaGridBlob\(part, opt\)/);
  assert.match(ae, /addImg\('기온_격자', await aeTaGridBlob\(\), taFade\)/);
  assert.match(ae, /if \(!taDone\) await addTa\(\);/);
  const w = read('js/wiring.js');
  assert.match(w, /\$\('#taGridOn'\)\.checked = taGridPref\(\);/);
  assert.match(w, /\$\('#taGridClear'\)\.onclick = \(\) => taGridClear\(\);/);
});
