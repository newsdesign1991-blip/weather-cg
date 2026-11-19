// 격자 예보로 칠하기(js/grid-load.js, 11-19): 항목 색·발표 찾기·고를 거리(시각·3시간 칸·기간)·판 합치기·연결
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appSource } = require('../tools/app-source.cjs');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const src = read('js/grid-load.js');
const ta = read('js/temp-load.js');

// 순수 부분 — temp-load 의 날짜 도우미(taDayDiff·TA_REL)와 grid-load 의 '── 화면 ──' 앞
const ctx = { Math, Date, Number, Object, Array, String, Set, Map, parseInt, Float32Array, Infinity, NaN };
vm.createContext(ctx);
vm.runInContext(ta.slice(ta.indexOf('const taDayDiff'), ta.indexOf('const taVal')) + '\n' + src.slice(0, src.indexOf('// ── 화면 ──'))
  + '\nthis.api = { GF_KINDS, GF_ORDER, gfStyle, gfD, gfS, gfAdd, gfRange, gfLatestBases, gfOptions, gfCombine };', ctx);
const A = ctx.api;
const J = (x) => JSON.parse(JSON.stringify(x));

test('항목 9가지 — 순서·변수·고르는 방식', () => {
  assert.deepEqual(J(A.GF_ORDER), ['tm', 'tmp', 'pty', 'pcp', 'sno', 'pop', 'sky', 'wsd', 'reh']);
  const v = Object.fromEntries(A.GF_ORDER.slice(1).map((k) => [k, A.GF_KINDS[k].vars + ':' + A.GF_KINDS[k].when]));
  assert.deepEqual(v, { tmp: 'TMP:hour', pty: 'PTY:win3', pcp: 'PCP:period', sno: 'SNO:period', pop: 'POP:hour', sky: 'SKY:hour', wsd: 'WSD:hour', reh: 'REH:hour' });
});

test('색 — 비/눈은 해설 지도 색(범주, 0 = 안 칠함), 강수량은 통보문 초록 구간, 바람 4·9·14m/s', () => {
  const p = A.gfStyle('pty');
  assert.equal(p.cat, true);
  assert.equal(p.idx(0), -1); assert.equal(p.hex[p.idx(1)], '#60D47E'); assert.equal(p.hex[p.idx(2)], '#3DC4E6'); assert.equal(p.hex[p.idx(3)], '#8E8EE6');
  const r = A.gfStyle('pcp');
  assert.equal(r.idx(0), -1); assert.equal(r.idx(0.2), -1); assert.equal(r.names[r.idx(1)], '5mm 미만'); assert.equal(r.names[r.idx(25)], '20~40mm'); assert.equal(r.names[r.idx(300)], '80mm 이상');
  const rain = read('js/bulletin.js').match(/const RAIN_SCALE = \[([\s\S]*?)\];/)[1].match(/#[0-9A-F]{6}/g);
  assert.deepEqual(J(r.hex), rain, '통보문 강수량 색과 같다');
  const w = A.gfStyle('wsd');
  assert.deepEqual([0, 3.9, 4, 8.9, 9, 14, 30].map((x) => w.names[w.idx(x)]), ['4m/s 미만', '4m/s 미만', '4~9m/s', '4~9m/s', '9~14m/s', '14m/s 이상', '14m/s 이상']);
  const po = A.gfStyle('pop'), rh = A.gfStyle('reh');   // 띄엄띄엄 오는 값(10%·5%) — 이름 경계의 값은 그 칸, 한 칸 아래는 아래 칸
  assert.deepEqual([0, 10, 20, 30, 40, 50, 90, 100].map((x) => po.idx(x)), [-1, -1, 0, 1, 1, 2, 4, 4]);
  assert.deepEqual([25, 30, 45, 50, 85, 90].map((x) => rh.names[rh.idx(x)]), ['30% 미만', '30~50%', '30~50%', '50~70%', '70~90%', '90% 이상']);
  assert.deepEqual([4, 5, 9, 10, 79, 80].map((x) => r.names[r.idx(x)]), ['5mm 미만', '5~10mm', '5~10mm', '10~20mm', '40~80mm', '80mm 이상']);
  const s = A.gfStyle('sky');
  assert.deepEqual([1, 3, 4, 2].map((x) => s.idx(x)), [0, 1, 2, -1]);
  for (const k of A.GF_ORDER.slice(1)) if (!A.GF_KINDS[k].ta) { const st = A.gfStyle(k); assert.equal(new Set(st.hex).size, st.hex.length, k + ' 단계마다 다른 색'); }
});

test('발표 — 지금에서 20분 뺀 가장 최근(2·5·8…23시)부터 셋, 끝 발효는 14시까지 글피·17시부터 그글피 자정', () => {
  assert.deepEqual(J(A.gfLatestBases(new Date(2026, 10, 19, 13, 4))), ['2026111911', '2026111908', '2026111905']);
  assert.deepEqual(J(A.gfLatestBases(new Date(2026, 10, 19, 11, 10))), ['2026111908', '2026111905', '2026111902']);
  assert.deepEqual(J(A.gfLatestBases(new Date(2026, 10, 19, 1, 0))), ['2026111823', '2026111820', '2026111817'], '자정 넘어 = 어제 23시');
  assert.deepEqual(J(A.gfRange('2026111911')), ['2026111912', '2026112300']);
  assert.deepEqual(J(A.gfRange('2026111817')), ['2026111818', '2026112300']);
  assert.equal(A.gfAdd('2026113023', 2), '2026120101');
});

test('고를 거리 — 시각(3시간마다, 지난 시각 뺌)·3시간 칸(발효 +1·+2·+3시)·기간(날짜별 합계 + 이틀 + 끝까지)', () => {
  const h = A.gfOptions('tmp', '2026111911', '2026111913');
  assert.equal(h[0].key, '2026111915'); assert.equal(h[0].label, '오늘(19일) 15시'); assert.equal(h[0].date, '19일 15시'); assert.equal(h[0].chip, '15시');
  assert.equal(h[h.length - 1].key, '2026112300');
  assert.ok(h.every((x) => +x.key.slice(8, 10) % 3 === 0));
  const w = A.gfOptions('pty', '2026111911', '2026111913');
  assert.equal(w[0].key, '2026111912'); assert.deepEqual(J(w[0].hours), ['2026111913', '2026111914', '2026111915']);
  assert.equal(w[0].label, '오늘(19일) 12~15시'); assert.equal(w[0].date, '19일 12~15시');
  const last = w[w.length - 1]; assert.equal(last.key, '2026112221'); assert.deepEqual(J(last.hours), ['2026112222', '2026112223', '2026112300']);
  const p = A.gfOptions('pcp', '2026111911', '2026111913');
  assert.deepEqual(J(p.map((x) => x.label)), ['오늘(19일) 13~24시', '내일(20일)', '모레(21일)', '글피(22일)', '오늘~내일(19~20일)', '내일~모레(20~21일)', '모레~글피(21~22일)', '발표된 끝까지(19~22일)']);
  assert.equal(p[0].hours[0], '2026111914'); assert.equal(p[0].hours.length, 11); assert.equal(p[1].hours.length, 24);
  assert.equal(p[1].hours[0], '2026112001'); assert.equal(p[1].hours[23], '2026112100', '자정 = 앞날 23~24시');
  assert.equal(p[4].date, '19~20일'); assert.equal(p[7].hours.length, 11 + 72);
  assert.deepEqual(J(A.gfOptions('tm', '2026111911', '2026111913')), []);
});

test('판 합치기 — 기간은 더하기(끝까지 빈 칸 = NaN), 비/눈 3시간은 비+눈 = 비/눈·눈만 = 눈·없음 = 0', () => {
  const f = (...v) => Float32Array.from(v);
  const s = A.gfCombine(A.GF_KINDS.pcp, [f(1, NaN, 0), f(2, NaN, 0), f(5, NaN, NaN)]);
  assert.deepEqual([s[0], s[2]], [8, 0]); assert.ok(Number.isNaN(s[1]));
  const t = A.gfCombine(A.GF_KINDS.pty, [f(1, 3, 0, 1, 4, 0), f(3, 3, 0, 1, 1, 2), f(0, 3, 0, 0, 0, 0)]);
  assert.deepEqual(Array.from(t), [2, 3, 0, 1, 1, 2]);
  const one = f(3, 4); assert.equal(A.gfCombine(A.GF_KINDS.tmp, [one]), one);
  // 격자 1시간 강수량·적설은 '1mm(1cm) 미만' = 0 — 같은 시각 비/눈 형태가 있으면 첫 단계(0.5)
  const pc = A.gfCombine(A.GF_KINDS.pcp, [f(0, 0, 0, 2, 0), f(0, 0, 0, 0, NaN)], [f(1, 3, 0, 1, 2), f(0, 0, 0, 0, 0)]);
  assert.deepEqual(Array.from(pc), [0.5, 0, 0, 2, 0.5], '비 = 미만, 눈만 = 강수량 아님, 양이 있으면 그대로');
  const sn = A.gfCombine(A.GF_KINDS.sno, [f(0, 0, 0)], [f(3, 1, 2)]);
  assert.deepEqual(Array.from(sn), [0.5, 0, 0.5], '적설 = 눈·비/눈만');
  assert.equal(A.gfStyle('pcp').idx(0.5), 0); assert.equal(A.gfStyle('sno').idx(0.5), 0);
  assert.match(src, /if \(g\.kind === 'ok' && K\.trace\) \{ gp = await gfFetchMany\('PTY', gfFc, w\.hours, prog\);/);
});

test('연결 — 항목 칩·불러오기에서 발표 찾기·칠하기 분기·범례 자동 항목·제목 자동 문구·단위 없는 항목', () => {
  assert.match(read('js/wiring.js'), /gfKindsWire\(\);/);
  assert.match(ta, /const gp = await gfProbe\(stale\);/);
  assert.match(ta, /if \(gfKind !== 'tm'\) return gfPaintGo\(\);/);
  assert.match(src, /return mapDrop\(gfPaintPick, '#taPaint'\);/);
  assert.match(read('js/data-maps.js'), /const g = gfLegendItems\(\);[^\n]*\n\s+if \(g\) return g;/);
  const b = read('js/bulletin.js');
  const re = new RegExp(b.match(/const AUTO_TITLE_RE = \/(.+)\/;/)[1]), ru = new RegExp(b.match(/const AUTO_UNIT_RE = \/(.+)\/i;/)[1], 'i');
  for (const k of A.GF_ORDER.slice(1)) { assert.ok(re.test(A.GF_KINDS[k].title), A.GF_KINDS[k].title); if (A.GF_KINDS[k].unit) assert.ok(ru.test(A.GF_KINDS[k].unit), A.GF_KINDS[k].unit); }
  assert.match(b, /else if \(unit != null && \(AUTO_UNIT_RE\.test\(s\) \|\| \(t\.autoBlank && !s\)\)\)/);
  const dre = new RegExp(ta.match(/const TA_DATE_RE = \/(.+)\/;/)[1]);
  for (const d of ['20일', '20일 15시', '19일 12~15시', '19~20일', '내일~모레']) assert.ok(dre.test(d), d);
  assert.ok(!dre.test('아침 최저기온'));
  const h = appSource(path.join(root, 'index.html'));
  assert.match(h, /id="gfKinds"/); assert.match(h, /id="taPickHead"/);
  // 태그 순서(temp-load → grid-load → forecast-panel)는 split-structure 테스트가 MODULES.md 표와 비교한다
  const md = read('MODULES.md');
  assert.ok(md.indexOf('`js/temp-load.js`') < md.indexOf('`js/grid-load.js`') && md.indexOf('`js/grid-load.js`') < md.indexOf('`js/forecast-panel.js`'));
});
