// AI 연결(Codex) 웹앱 쪽 — js/llm-link.js·js/llm-map.js(태풍·확대·숫자 라벨): 명령 이름이 desktop/llm-tools.js 와 같은지, 지역 이름·색 알아듣기, 되돌리기 한 칸, 설정 메뉴 글, 배선.
// 진짜 앱에서 명령을 부리는 점검 = desktop/test/llm-flow-check.cjs(--net 이면 기상청 자료까지).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const appSource = require('../tools/app-source.cjs');
const T = require('../desktop/llm-tools');

const root = path.join(__dirname, '..');
const html = appSource(path.join(root, 'index.html')).replace(/\r\n/g, '\n');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const LAB = read('js/labels-mountains.js'), TYC = read('js/typhoon-core.js');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const PLACE = cut(LAB, '// ===================== 라벨 자리 잡기', '// ===================== 산 표시');   // 라벨 자리 고르기(labelPlace)
const DATES = cut(TYC, 'const _typRangeNorm =', '\n') + '\n';
const WORDS = cut(read('js/presets.js'), 'const titleJoin =', '// VF 제목 바');   // 제목 글자 지키기 — 앱의 [밝은 모드] 단추도 같이 쓴다
const SRC = read('js/llm-link.js') + '\n' + read('js/llm-map.js').replace("'use strict';", '') + '\n' + read('js/llm-anim.js').replace("'use strict';", '') + '\n' + PLACE + DATES + WORDS;

// 앱의 나머지는 가짜로 — 이 파일이 하는 일만 본다
function app(more) {
  const undoStack = [], log = [];
  const c = {
    window: {}, console, setTimeout, Promise, S: { style: 'sgg', res: '1920x1080', texts: [] }, undoStack, redoStack: [], MAP: { styles: {}, sea: [] },
    $: () => null, hex: (t) => (/^#[0-9a-f]{6}$/i.test(t) ? t.toUpperCase() : null), wrnColorOf: (w, l) => ({ '폭염경보': '#FA2E1E', '풍랑주의보': '#A9EFB0' })[w + l] || null,
    startScreenOn: () => false, closeBusyWhat: () => '', painting: false, brushStroke: null, animPlaying: false, animT: null, updateUndoBtns: () => log.push('btns'),
    TA_DATE_RE: /^(오늘|내일|모레|\d+일)/, AUTO_TITLE_RE: /강수량|기온|적설/, AUTO_UNIT_RE: /^단위/, pushUndo: () => undoStack.push({ n: undoStack.length }), renderTexts: () => log.push('texts'), refreshPanel: () => {}, log, ...more,
  };
  vm.createContext(c); vm.runInContext(SRC + '\n;this.api = { LLM_CMDS, LLM_READ, llmResolve, llmColor, llmRun, llmMenuHTML, llmStartHTML, llmReady, llmWire, llmStart, _llm, llmSubSpot, LLM_FIRST, llmZones, llmTextOf, llmLabelGroups, llmInk, labelPlace, llmDay, llmSpan, llmLabelIdx, llmTypKey, llmTypPick, llmTypMeets, llmCityName, llmShortNames, keepTitleWords };', c);
  return c;
}
const Z = (id, sido, zone, gu) => ({ id, sido, zone, ...(gu ? { gu } : {}) });
const SGG = [Z('강원/고성군', '강원', '고성군'), Z('강원/강릉시', '강원', '강릉시'), Z('경남/고성군', '경남', '고성군'), Z('경남/남해군', '경남', '남해군'), Z('광주/광주', '광주', '광주'), Z('경기/광주시', '경기', '광주시'), Z('경북/울릉군', '경북', '울릉군')];
const W = (id, zone) => ({ id, sido: zone, zone });
const WARN = [W('L1080600', '고성'), W('L1022110', '고성평지'), W('L1022120', '고성산지'), W('L1021110', '강릉평지'), W('L1021120', '강릉산지'), W('L1030100', '대전'), W('L1082500', '부산동부'), W('L1080300', '남해'), W('L1090500', '제주도산지'), W('L1091310', '제주시서부')];
const SEA = [W('S1151100', '강원북부'), W('S1151200', '강원중부'), W('S1152010', '동해중부안쪽먼바다'), W('S1131100', '울산앞바다'), W('S1323100', '제주도북부앞바다')];
const names = (r) => (r.ids ? r.ids.join(' ') : r.many ? '? ' + r.many.join(', ') : 'none');

test('명령 이름 — AI 에게 알려 준 목록(desktop/llm-tools.js)과 실행표가 같다, 읽기 표시도 같다', () => {
  const { api } = app();
  assert.deepEqual(Object.keys(api.LLM_CMDS).sort(), T.TOOLS.map((t) => t.name).sort());
  assert.deepEqual([...api.LLM_READ].sort(), T.TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name).sort());
  // 지도·예보·미세먼지 종류도 앱에 있는 것만
  for (const k of Object.keys(T.FORECAST_KINDS)) assert.match(read('js/grid-load.js'), new RegExp('^\\s*' + k + ':', 'm'), k);
  for (const k of Object.keys(T.AIR_KINDS)) assert.ok(SRC.includes(`${k}: { st:`), k);
  for (const k of Object.keys(T.CGS)) assert.ok(SRC.includes(`${k}: '${T.CGS[k]}'`), k);
});

test('지역 이름 — 시도 전체·앞말·모호하면 되묻기·없으면 없음', () => {
  const { api } = app(), r = (q) => names(api.llmResolve(q, SGG, [{ ids: ['mtn:halla'], name: '제주 한라산 (산 표시)' }]));
  assert.equal(r('강원'), '강원/고성군 강원/강릉시'); assert.equal(r('강원특별자치도'), r('강원')); assert.equal(r('경상남도 전체'), '경남/고성군 경남/남해군');
  assert.equal(r('강릉'), '강원/강릉시'); assert.equal(r('강릉시'), '강원/강릉시'); assert.equal(r('경남 고성'), '경남/고성군'); assert.equal(r('강원/고성군'), '강원/고성군');
  assert.equal(r('고성'), '? 강원 고성군, 경남 고성군'); assert.equal(r('광주'), '광주/광주'); assert.equal(r('경기 광주'), '경기/광주시'); assert.equal(r('광주시'), '? 경기 광주시, 광주', '경기 광주시인가 광주광역시인가'); assert.equal(r('광주광역시'), '광주/광주');
  assert.equal(r('울릉도'), 'none'); assert.equal(r('한라산'), 'mtn:halla'); assert.equal(r('평양'), 'none'); assert.equal(r(''), 'none');
});

test('지역 이름 — 특보 지도: 구역코드로 시도를 붙이고, 해역 이름으로 바다를 찾는다', () => {
  const c = app({ curZones: () => WARN }); c.S.style = 'warnsea'; c.MAP.sea = SEA;
  const zones = c.api.llmZones(), r = (q) => names(c.api.llmResolve(q, zones, []));
  assert.equal(r('강원'), 'L1022110 L1022120 L1021110 L1021120'); assert.equal(r('부산'), 'L1082500'); assert.equal(r('대전'), 'L1030100'); assert.equal(r('제주도'), 'L1090500 L1091310');
  assert.equal(r('강릉'), 'L1021110 L1021120'); assert.equal(r('강원 고성'), 'L1022110 L1022120'); assert.equal(r('경남 고성'), 'L1080600');
  assert.match(r('고성'), /^\? 경남 고성, 강원 고성평지, 강원 고성산지$/);
  assert.equal(r('동해중부앞바다'), 'S1151100 S1151200'); assert.equal(r('동해중부전해상'), 'S1151100 S1151200 S1152010'); assert.equal(r('동해 앞바다'), 'S1151100 S1151200 S1131100');
  assert.equal(r('강원중부앞바다'), 'S1151200'); assert.equal(r('제주도앞바다'), 'S1323100'); assert.equal(r('남해'), 'L1080300', '육지 남해');
  c.S.style = 'warn'; assert.equal(names(c.api.llmResolve('동해중부앞바다', c.api.llmZones(), [])), 'none', '바다 없는 지도');
});

test('색 — 코드·이름·특보 이름, 모르면 null', () => {
  const { api } = app(), k = (c) => api.llmColor(c);
  assert.deepEqual(['#fa2e1e', '#f00', '빨강', '빨간색', '하늘색', '남색', '흰색', '하얀색', '검은색', '폭염경보', '풍랑 특보'].map(k), ['#FA2E1E', '#FF0000', '#FA2E1E', '#FA2E1E', '#5BC5F2', '#1B3AA0', '#FFFFFF', '#FFFFFF', '#000000', '#FA2E1E', '#A9EFB0']);
  for (const c of ['무지개', '', null, 'red;}', 'constructor', '<b>']) assert.equal(k(c), null, String(c));
});

test('글자 바꾸기 — 모양으로 줄을 찾고, 고친 뒤에도 기본 줄로 찾는다. 꾸밈 조각은 지운다', () => {
  const c = app({ RES: { '1920x1080': { label: '노말 CG', size: [1920, 1080] } } });
  c.S.texts = [{ id: 't1', txt: '내일' }, { id: 't2', txt: '예상 강수량', runs: [{}] }, { id: 't3', txt: '단위 : mm' }, { id: 'x9', txt: '메모' }];
  const r = c.api.LLM_CMDS.set_texts({ title: '시험', unit: '', texts: [{ id: 'x9', text: '새 메모' }] });
  assert.equal(r.changed, 3); assert.equal(c.undoStack.length, 1); assert.ok(!('runs' in c.S.texts[1]) && c.S.texts[2].autoBlank === 1);
  assert.equal(c.api.llmTextOf('title').id, 't2'); assert.equal(c.api.llmTextOf('unit').id, 't3');
  assert.equal(c.api.LLM_CMDS.set_texts({ title: '시험' }).changed, 0); assert.equal(c.undoStack.length, 1, '그대로면 되돌리기 칸을 안 쌓는다');
  assert.throws(() => c.api.LLM_CMDS.set_texts({ texts: [{ id: 'no', text: '' }] }), /없는 글자 id/); assert.throws(() => c.api.LLM_CMDS.set_texts({}), /하나는/);
});

test('칠한 지역 라벨 — 통째로 칠한 구는 하나, 일부면 동마다, 색이 다른 동은 따로, 시군 지도는 시도로', () => {
  const { api } = app(), D = [Z('a1', '서울', '역삼동', '강남구'), Z('a2', '서울', '논현동', '강남구'), Z('a3', '서울', '신사동', '강남구'), Z('b1', '서울', '한남동', '용산구'), Z('b2', '서울', '이촌동', '용산구')];
  const g = (zs, F) => api.llmLabelGroups(zs, F).map((x) => `${x.name}:${x.ids.join('+')}:${x.color}`).join(' ');
  assert.equal(g(D, { a1: '#6be07a', a2: '#6BE07A', a3: '#6BE07A', b1: '#FA2E1E' }), '강남구:a1+a2+a3:#6BE07A 한남동:b1:#FA2E1E');
  assert.equal(g(D, { a1: '#6BE07A', a2: '#6BE07A', a3: '#000000' }), '강남구:a1+a2:#6BE07A 신사동:a3:#000000'); assert.equal(g(D, { b1: '#6BE07A', b2: '#000000' }), '한남동:b1:#6BE07A 이촌동:b2:#000000', '반반이면 동마다');
  assert.equal(g(SGG, { '강원/고성군': '#111111', '강원/강릉시': '#111111', '광주/광주': '#222222', '경남/남해군': '#333333' }), '강원:강원/고성군+강원/강릉시:#111111 남해군:경남/남해군:#333333 광주:광주/광주:#222222'); assert.equal(g(SGG, {}), '');
});

test('라벨 글자색 — 연한 칠은 같은 계열 짙은 색, 진한 칠은 흰색(어제 만든 CG와 같게)', () => {
  const { api } = app({ RAMPS: [{ cols: ['#E2F9E4', '#A9EFB0', '#6BE07A', '#2ECC4A', '#00E81E', '#12A62B', '#0B7220', '#064515'] }, { cols: ['#FFF7DE', '#FCE4B3', '#FFDD73', '#FFCE00', '#FFC800', '#FBA800', '#F57C00', '#B35400'] }] });
  assert.deepEqual(['#A9EFB0', '#6BE07A', '#12A62B', '#0B7220', '#064515', '#FA2E1E'].map(api.llmInk), ['#064515', '#064515', '#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF']);
  assert.equal(api.llmInk('#FFCE00'), '#382D00', '계열 끝 색이 덜 짙으면 그 색을 어둡게');
});

test('라벨 자리 — 서로·제목과 안 겹치고 화면 안, 상자는 자기 칠에 걸치고, 지시선은 칠 밖에', () => {
  const { api } = app(), sq = (x, y, s) => { const o = []; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) o.push([x + (i + 0.5) * s / 10, y + (j + 0.5) * s / 10, s * s / 100]); return o; };
  const list = [[300, 300], [420, 300], [300, 420], [420, 420], [0, 0], [1780, 940]].map(([x, y]) => ({ pts: sq(x, y, 120), w: 130, h: 64, leader: false })).concat([[900, 500], [930, 500], [900, 530]].map(([x, y]) => ({ pts: sq(x, y, 28), w: 150, h: 64, leader: true })));
  const title = { x0: 100, y0: 200, x1: 700, y1: 300 }, at = api.labelPlace(list, [title], sq(960, 440, 60), 1920, 1080), R = at.map((p, i) => ({ x0: p.x - list[i].w / 2, y0: p.y - 32, x1: p.x + list[i].w / 2, y1: p.y + 32 }));
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, on = (i) => list[i].pts.filter(([x, y]) => x > R[i].x0 && x < R[i].x1 && y > R[i].y0 && y < R[i].y1).length;
  R.forEach((r, i) => { assert.ok(!hit(r, title), '제목 ' + i); assert.ok(r.x0 >= 0 && r.y0 >= 0 && r.x1 <= 1920 && r.y1 <= 1080, '화면 ' + i); R.slice(i + 1).forEach((q, j) => assert.ok(!hit(r, q), `겹침 ${i}×${i + 1 + j}`)); });
  for (let i = 0; i < 6; i++) assert.ok(on(i) > 5 && on(i) < 70, `걸침 ${i} ${on(i)}`); for (let i = 6; i < 9; i++) assert.equal(on(i), 0, '지시선 라벨이 제 칠을 가림 ' + i);
});

test('라벨 자리 — 자료 숫자 라벨(home)은 제자리, 겹치는 것만 비킨다 · 태풍 라벨(side)은 점 옆에', () => {
  const { api } = app(), H = (x, y) => ({ pts: [[x, y, 1]], w: 100, h: 60, leader: false, home: [x, y] }), P = (x, y) => ({ pts: [[x, y, 1]], w: 200, h: 60, leader: true, side: true });
  const a = api.labelPlace([H(300, 300), H(320, 330), H(900, 500)], [], [], 1920, 1080); assert.deepEqual([a[2].x, a[2].y], [900, 500]);
  const moved = [a[0], a[1]].map((p, i) => Math.hypot(p.x - [300, 320][i], p.y - [300, 330][i])); assert.ok(moved.every((d) => d < 140) && (Math.abs(a[0].x - a[1].x) >= 100 || Math.abs(a[0].y - a[1].y) >= 60), JSON.stringify(a));
  const cl = { ...H(400, 300), clear: true }, dots = Array.from({ length: 12 }, (_, i) => [400, 200 + i * 20, 1000]); assert.ok(Math.abs(api.labelPlace([cl], [], dots, 1920, 1080)[0].x - 400) >= 50, '선을 덮지 않게(clear)'); assert.equal(api.labelPlace([H(400, 300)], [], dots, 1920, 1080)[0].x, 400);
  const path = Array.from({ length: 40 }, (_, i) => [900, 200 + i * 15, 1000]), b = api.labelPlace([P(900, 300), P(900, 500), P(900, 700)], [], path, 1920, 1080);
  b.forEach((p) => assert.ok(Math.abs(p.x - 900) >= 100, '길을 덮지 않고 옆에 ' + JSON.stringify(p)));
});

test('태풍 — 날짜 읽기·기간·라벨 간격·이름 맞추기', () => {
  const { api } = app({ typhoonDateTimeKST: (t) => t });
  assert.equal(api.llmDay('2022-09-03', 'from'), '2022-09-03'); assert.equal(api.llmDay('2022.9.3 9:00', 'from'), '2022-09-03T09:00'); assert.equal(api.llmDay('2022년 9월 3일', 'from'), '2022-09-03');
  for (const v of ['9월 3일', '2022-02-30', '2022-13-01', '어제', '']) assert.throws(() => api.llmDay(v, 'from'), /from 은/, v);
  assert.throws(() => api.llmSpan({ from: '2022-09-06', to: '2022-09-03' }), /뒤예요/); assert.equal(JSON.stringify(api.llmSpan({ from: '2022-09-03', to: '2022-09-03' })), '{"from":"2022-09-03","to":"2022-09-03"}');
  const vis = []; for (let d = 3; d <= 5; d++) for (let h = 3; h < 24; h += 3) vis.push({ i: vis.length, t: `2022-09-0${d}T${String(h).padStart(2, '0')}:00` });
  const at = (e) => api.llmLabelIdx(vis, e).map((i) => vis[i].t.slice(8, 13)).join(' ');
  assert.equal(at('day'), '03T09 04T09 05T09'); assert.equal(at('ends'), '03T03 05T21'); assert.equal(at('none'), ''); assert.equal(at('12h'), '03T09 03T21 04T09 04T21 05T09 05T21'); assert.equal(at('6h').split(' ').length, 12);
  assert.equal(api.llmLabelIdx([{ i: 7, t: '2022-09-03T21:00' }], 'day').join(), '7', '오전 자료가 없는 날은 있는 것으로');
  assert.equal(api.llmTypKey('제11호 태풍 힌남노'), '힌남노'); assert.equal(api.llmTypKey('HINNAMNOR (JTWC 12W)'), 'hinnamnorjtwc12w');
  const L = [{ tno: '11', name: '제11호 태풍 힌남노' }, { tno: '12', name: '제12호 태풍 무이파' }, { tno: '3', name: '제3호 열대저압부', td: true }];
  assert.equal(api.llmTypPick(L, null), null, '여럿이면 되묻는다'); assert.equal(api.llmTypPick(L.slice(1), null)[0].tno, '12', '태풍이 하나면 그것'); assert.equal(api.llmTypPick(L, { name: '힌남노' })[0].tno, '11'); assert.equal(api.llmTypPick(L, { number: 12 })[0].tno, '12'); assert.equal(api.llmTypPick(L, { name: '매미' }), null);
  assert.deepEqual(['서울', '강원 고성', '수원시', '세종특별자치시', '경기/광주시', '구리시'].map(api.llmCityName), ['서울', '강원 고성', '수원', '세종', '광주', '구리']);
  const ids = ['강원/춘천시', '강원/고성군', '경남/고성군', '경기/수원시'], nm = (...l) => { const x = l.map(([i, name]) => ({ ids: [i], name })); api.llmShortNames(x, ids); return x.map((v) => v.name).join(); };
  assert.equal(nm(['강원/춘천시', '강원 춘천'], ['강원/고성군', '강원 고성']), '춘천,고성', '한 도만이면 도 이름을 뗀다'); assert.equal(nm(['강원/춘천시', '강원 춘천'], ['경기/수원시', '수원'], ['강원/고성군', '강원 고성']), '춘천,수원,강원 고성', '다른 도에도 있는 이름은 둔다'); assert.equal(nm(['강원/고성군', '강원 고성'], ['경남/고성군', '경남 고성']), '강원 고성,경남 고성');
});

test('새 명령 약속 — 지난 발표·여러 태풍·기관은 까닭을 말하며 거절, 태풍 아닌 지도에서는 안내', async () => {
  const c = app({ apiKey: () => 'k', pingHelper: async () => ({ up: true }), isTyphoon: () => false, isTyphoonCompare: () => false }), CM = c.api.LLM_CMDS, no = (n, a, re) => assert.rejects(async () => CM[n](a), re);
  await no('load_typhoon', { typhoons: [{ name: '힌남노' }, { name: '매미' }] }, /compare: true/); await no('load_typhoon', { sources: ['kma', 'jma'] }, /compare: true/); await no('load_typhoon', { sources: ['cwa'] }, /모르는 기관/);
  await no('load_typhoon', { sources: ['jma'], issued_at: '2022-09-04' }, /기상청 자료만/); await no('load_typhoon', { from: '2022-09-06', to: '2022-09-01' }, /뒤예요/); await no('edit_typhoon', { labels: 'day' }, /load_typhoon/); await no('filter_warnings', { only: ['한파'] }, /load_warnings/);
  await no('zoom_map', {}, /하나를 주세요/); await no('set_look', {}, /하나를 주세요/); assert.equal(c.undoStack.length, 0, '거절하면 되돌리기 칸도 안 쌓는다');
  c.apiKey = () => ''; await no('find_typhoons', {}, /API 설정/); c.apiKey = () => 'k'; c.pingHelper = async () => ({ up: false }); await no('find_typhoons', {}, /껐다 켜/);
});

test('밝기·CG 종류를 바꿔도 제목 글자는 지금 것 — 모양은 새 배치, 한 줄 배치(VF)는 이어 붙이고 단위 꼴을 맞춘다', () => {
  const { api } = app(), T3 = (a, b, c, m) => [{ id: 't1', txt: a, x: m }, { id: 't2', txt: b, x: m }, { id: 't3', txt: c, x: m }], show = (l) => l.map((t) => (t.off ? '(숨김)' : t.txt)).join(' | ');
  const old = T3('23일', '낮 최고기온', '단위 : ℃', 1), light = T3('내일~모레', '예상 강수량', '단위 : mm', 2); light[1].runs = [1];
  api.keepTitleWords(old, light); assert.equal(show(light), '23일 | 낮 최고기온 | 단위 : ℃'); assert.ok(light.every((t) => t.x === 2) && !light[1].runs, '자리는 새 배치');
  const vf = [{ id: 't1', txt: '주말 예상 강수량' }, { id: 't3', txt: 'mm' }]; api.keepTitleWords(old, vf); assert.equal(show(vf), '23일 낮 최고기온 | ℃');
  const back = T3('내일~모레', '예상 강수량', '단위 : mm', 3); api.keepTitleWords(vf, back); assert.equal(show(back), '23일 | 낮 최고기온 | 단위 : ℃', '두 줄이던 제목은 다시 두 줄로');
  const hid = T3('가', '나', '다', 4); api.keepTitleWords([{ ...old[0], off: 1 }, old[1], old[2], { id: 'x9', txt: '사용자가 더한 줄', x: 7 }], hid); assert.equal(show(hid), '(숨김) | 낮 최고기온 | 단위 : ℃ | 사용자가 더한 줄');
});

test('앱의 [밝은 모드]·[어두운 모드] 단추 — 제목 글자는 그대로, 더한 줄도 남고 글자색은 새 모드 것, 되돌리기 한 칸', () => {
  const MODE = cut(read('js/panels.js'), 'function setCgMode(light) {', 'function markCgMode()'), calls = [];
  const T3 = (a, b, c, col) => [{ id: 't1', txt: a, col }, { id: 't2', txt: b, col }, { id: 't3', txt: c, col }], S = { res: '1920x1080', texts: [...T3('23일', '낮 최고기온', '단위 : ℃', '#FFFFFF'), { id: 'x9', txt: '서울·경기', col: '#FFFFFF' }] };
  let saved = true; const c = { S, status: () => {}, mapFrame: () => 1, labelsFollowMap: () => calls.push('follow'), markCgMode: () => {}, buildBgBtns: () => {}, renderAll: () => calls.push('all'), renderTexts: () => calls.push('texts'), syncPanelFromState: () => calls.push('panel'), itemRect: () => null, pushUndo: () => calls.push('undo'),
    applyCgDefaults: (l) => { S.cgLight = l; for (const t of S.texts) t.col = l ? '#071251' : '#FFFFFF'; },
    applyPreset: () => { if (!saved) return false; S.texts = T3('내일~모레', '예상 강수량', '단위 : mm', S.cgLight ? '#071251' : '#FFFFFF'); return true; } };
  vm.createContext(c); vm.runInContext(WORDS + MODE + '\n;this.go = setCgMode;', c);
  const show = () => S.texts.map((t) => t.txt + t.col).join(' ');
  c.go(true); assert.equal(show(), '23일#071251 낮 최고기온#071251 단위 : ℃#071251 서울·경기#071251'); assert.deepEqual(calls, ['undo', 'texts', 'panel', 'follow'], '글자를 되돌린 뒤 화면·왼쪽 칸을 맞춘다');
  c.go(false); assert.equal(show(), '23일#FFFFFF 낮 최고기온#FFFFFF 단위 : ℃#FFFFFF 서울·경기#FFFFFF');
  saved = false; c.go(true); assert.ok(/^23일#071251 낮 최고기온/.test(show()), '저장된 배치가 없을 때도');
});

test('CG 종류를 노말 → VF → 노말 — 한 줄로 이었던 날짜·제목이 다시 두 줄로, VF 에서 고친 글은 그대로, 더한 줄은 제목 크기에 맞춰 옮긴다', () => {
  const { api } = app(), N = () => [{ id: 't1', txt: '내일~모레', x: 138, y: 244, size: 84 }, { id: 't2', txt: '예상 강수량', x: 136, y: 350, size: 85 }, { id: 't3', txt: '단위 : mm', x: 140, y: 419, size: 31 }];
  const V = () => [{ id: 't1', txt: '주말 예상 강수량', x: 1161, y: 212, size: 61 }, { id: 't3', txt: 'mm', x: 1554, y: 219, size: 32 }], show = (l) => l.map((t) => (t.off ? '(숨김)' : t.txt)).join(' | ');
  const mine = N(); mine[0].txt = '23일'; mine[1].txt = '낮 최고기온'; mine[2].txt = '단위 : ℃'; mine.push({ id: 'x9', txt: '자료 : 기상청', x: 138, y: 484, size: 42 });
  const vf = V(); api.keepTitleWords(mine, vf, 1); assert.equal(show(vf), '23일 낮 최고기온 | ℃ | 자료 : 기상청'); const add = vf[2]; assert.deepEqual([add.x, add.y, add.size], [1161, Math.round(212 + 240 * 61 / 84), Math.round(42 * 61 / 84)]);
  const vfL = V(); api.keepTitleWords(vf, vfL); assert.equal(show(vfL), show(vf), 'VF 안에서 밝기만');
  const back = N(); api.keepTitleWords(vfL, back, 1); assert.equal(show(back), '23일 | 낮 최고기온 | 단위 : ℃ | 자료 : 기상청'); assert.ok(!back[0].two && Math.abs(back[3].y - 484) <= 1 && Math.abs(back[3].size - 42) <= 1);
  vf[0].txt = '내일 낮 전국 기온'; const b2 = N(); api.keepTitleWords(vf, b2, 1); assert.equal(show(b2), '내일 낮 전국 기온 | (숨김) | 단위 : ℃ | 자료 : 기상청', '고친 글은 나누지 않는다');
});

test('VF 한 줄 제목 — 다른 예보를 칠하면 날짜·제목·단위가 제 토막만 바뀐다(옛 날짜·항목이 안 남게)', () => {
  const BUL = read('js/bulletin.js'), AUTO = cut(BUL, 'const AUTO_TITLE_RE =', '// 한 도의 시군들을'), DATE = cut(read('js/temp-load.js'), 'const TA_DATE_RE =', 'let _taLast');
  const S = { res: '1920x1080-vf', texts: [{ id: 't1', txt: '23일 낮 최고기온', two: ['23일', '낮 최고기온'] }, { id: 't3', txt: '℃' }] }, c = { S }; vm.createContext(c); vm.runInContext(WORDS + AUTO + DATE + '\n;this.api = { autoTitleTexts, taSetDate };', c);
  const show = () => S.texts.map((t) => t.txt).join(' | ');
  assert.ok(c.api.autoTitleTexts('예상 강수량', '단위 : mm')); assert.ok(c.api.taSetDate('24~25일')); assert.equal(show(), '24~25일 예상 강수량 | mm');
  c.api.autoTitleTexts('하늘 상태', ''); assert.equal(show(), '24~25일 하늘 상태 | '); c.api.autoTitleTexts('아침 최저기온', '단위 : ℃'); assert.equal(show(), '24~25일 아침 최저기온 | ℃'); assert.ok(!c.api.autoTitleTexts('아침 최저기온', '단위 : ℃'));
  S.texts[0].txt = '내일 한파 절정'; c.api.autoTitleTexts('예상 강수량', '단위 : mm'); c.api.taSetDate('1일'); assert.equal(show(), '내일 한파 절정 | ℃', '사용자가 고친 제목은 안 건드린다');
});

test('실행 — 되돌리기 한 칸으로 묶기, 한 번에 하나, 렌더 중·그리는 중이면 거절, 없는 이름·오류는 글로', async () => {
  const c = app(), go = (n, a) => c.api.llmRun(n, a), CM = c.api.LLM_CMDS;
  c.pushUndo(); const first = c.undoStack[0];
  CM.set_texts = async () => { c.pushUndo(); c.pushUndo(); c.pushUndo(); return { a: 1 }; };
  const r = await go('set_texts'); assert.equal(r.ok, true); assert.equal(r.text, '{"a":1}');
  assert.equal(c.undoStack.length, 2); assert.equal(c.undoStack[0], first); assert.equal(c.undoStack[1].n, 1, '명령 전 모습을 남긴다');
  CM.set_texts = async () => { c.pushUndo(); throw new Error('안 됨'); }; const e = await go('set_texts'); assert.deepEqual([e.ok, e.text], [false, '안 됨']);
  let free; CM.get_status = () => new Promise((q) => { free = q; }); const p = go('get_status'); const busy = await go('undo'); assert.ok(!busy.ok && /아직 하는 중/.test(busy.text)); free({}); await p;
  c.closeBusyWhat = () => 'render'; assert.match((await go('set_texts')).text, /추출/); CM.get_status = () => ({}); assert.equal((await go('get_status')).ok, true); c.closeBusyWhat = () => '';
  vm.runInContext('painting = true', c); assert.match((await go('set_texts')).text, /그리는 중/); vm.runInContext('painting = false', c);
  for (const n of ['nope', 'constructor', '__proto__', 'toString']) assert.equal((await go(n)).ok, false, n);
});

test('설정 메뉴 — 꺼짐·연결 전·켜짐·Codex 없음·다른 자리, 글자는 막는다', () => {
  const { api } = app(), h = api.llmMenuHTML, on = { on: true, open: true, codex: true };
  assert.match(h(null), /꺼짐/); assert.doesNotMatch(h({ on: false, codex: true }), /data-llm-act/); assert.doesNotMatch(h({ on: false }), /checked/);
  assert.match(h(on), /연결 전[\s\S]*checked[\s\S]*data-llm-act="on">Codex에 연결하기/); assert.match(h({ ...on, other: true }), /이 앱으로 바꾸기/);
  assert.match(h({ ...on, registered: true, last: { title: '<b>칠하기', at: 1 } }), /켜짐[\s\S]*data-llm-act="off"[\s\S]*&lt;b&gt;칠하기/); assert.match(h({ ...on, registered: true, busy: 'x' }), /작업 중/);
  assert.doesNotMatch(h({ ...on, codex: false }), /data-llm-act/); assert.match(h(on, '메모<'), /메모&lt;/);
});

test('첫 대화 글 — 연결된 뒤에만 [첫 대화 글 복사], 펼쳐 보기, 글 속 도구·메뉴 이름이 실제와 같다', () => {
  const { api } = app(), h = api.llmMenuHTML, on = { on: true, open: true, codex: true }, F = api.LLM_FIRST;
  assert.doesNotMatch(h(on), /data-llm-act="copy"/); const reg = h({ ...on, registered: true }); assert.match(reg, /class="pri" data-llm-act="copy">첫 대화 글 복사<[\s\S]*data-llm-act="show" aria-expanded="false">글 보기</); assert.doesNotMatch(reg, /llmFirst/);
  assert.match(h({ ...on, registered: true }, '', true), /class="llmFirst"[\s\S]*\[먼저 할 일\][\s\S]*aria-expanded="true">글 접기</);
  assert.ok(F.includes("'" + require('../desktop/llm-link').SERVER + "'"), '서버 이름'); for (const n of F.match(/\b[a-z]+_[a-z_]+\b/g)) assert.ok(T.TOOLS.some((t) => t.name === n), n);
  assert.ok(reg.includes('Codex가 이 앱을 쓰게 하기') && F.includes("'Codex가 이 앱을 쓰게 하기'") && F.includes("'AI 연결'")); assert.match(html, /AI 연결/); assert.ok(F.length < 1600, '길이 ' + F.length);
});

test('Codex로 시작 — 설정 메뉴 단추(앱이 있을 때), 창의 단계: 없음·연결 전·꺼짐·다른 자리·연결됨·막 연결함·열었음', () => {
  const { api } = app(), on = { on: true, open: true, codex: true, registered: true, app: true }, H = api.llmStartHTML;
  assert.match(api.llmMenuHTML(on), /class="pri" data-llm-act="start">Codex로 시작<[\s\S]*class="llmCopy" data-llm-act="copy">첫 대화 글 복사</); assert.doesNotMatch(api.llmMenuHTML({ ...on, app: false }), /data-llm-act="start"/);
  const acts = (h) => [...h.matchAll(/data-llm-start="(\w+)"/g)].map((m) => m[1]).join(' ');
  assert.equal(acts(H(null)), 'check'); assert.match(H({ codex: false }), /이 PC에 Codex가 없어요/);
  assert.equal(acts(H({ codex: true })), 'link'); assert.match(H({ codex: true }), /Codex에 연결하기[\s\S]*llmStep off/); assert.match(H({ ...on, on: false }), /data-llm-start="link">켜기</); assert.match(H({ codex: true, other: true }), /이 앱으로 바꾸기/);
  const ready = H(on); assert.equal(acts(ready), 'open copy'); assert.match(ready, /llmStep done[\s\S]*tossBtn pri" data-llm-start="open">Codex 새 대화 열기</); assert.doesNotMatch(ready, /껐다 켜/);
  assert.match(H(on, { fresh: true }), /먼저 완전히 껐다 켜 주세요/); assert.match(H(on, { opened: true }), /새 대화를 열었어요[\s\S]*다시 열기/);
  assert.equal(acts(H({ ...on, app: false })), 'copy'); assert.match(H(on, { note: '메모<' }), /메모&lt;/); assert.ok(!/\p{Extended_Pictographic}/u.test(ready));
});

test('Codex로 시작 — 연결돼 있으면 바로 열고, 막 연결했으면 사람이 누를 때, 못 열면 글을 복사, 첫 지도가 그려지면 창이 닫힌다', async () => {
  const run = async (st, o = {}) => {
    const log = [], el = (x) => ({ classList: { add() {} }, contains: () => false, querySelector: () => null, focus() {}, isConnected: true, ...x }), band = {}, box = {}; let call = null;
    const d = { llmState: async () => ({ ...st }), llmSet: async () => { log.push('set'); st.on = true; return { ...st }; }, llmCodex: async () => { log.push('reg'); st.registered = true; return { ok: true }; },
      llmOpen: async () => { log.push('open'); return { ok: !o.bad }; }, onLlmCall: (f) => { call = f; }, onLlmState: () => {}, llmReply: () => log.push('reply') };
    let start = !o.working, modal = null;
    const c = app({ window: { wcgDesktop: d }, navigator: { clipboard: { writeText: async (t) => { log.push('copy ' + t.length); } } }, document: { activeElement: null }, startScreenOn: () => start, closeCgSetup: () => log.push('scene-close'), _closeMenu: null,
      $: (s) => (s === '#cgsCodex' ? band : s === '#llmBox' ? box : null),
      tossModal: (t) => { modal = { ov: el(), body: el(), card: el(), close: () => { log.push('close'); t.onClose(); } }; return modal; } });
    c.api.llmWire(); assert.equal(band.hidden, false); await band.onclick();
    const click = async (a) => { const b = { dataset: { llmStart: a } }; modal.body.onclick({ target: { closest: () => b } }); for (let i = 0; i < 20; i++) await null; await new Promise((r) => setTimeout(r, 0)); };
    return { c, log, click, html: () => modal.body.innerHTML, call: (n) => call({ id: 1, name: n, args: {} }), begin: () => { start = false; } };
  };
  const on = { on: true, open: true, codex: true, registered: true, app: true };
  const a = await run({ ...on }); assert.deepEqual(a.log, ['open'], '시작 화면이면 장면 설정 창은 둔다'); assert.match(a.html(), /새 대화를 열었어요/);
  a.c.api.LLM_CMDS.get_status = async () => ({}); a.c.api.LLM_CMDS.set_scene = async () => { a.begin(); return {}; };
  await a.call('get_status'); assert.ok(!a.log.includes('close')); await a.call('set_scene'); assert.deepEqual(a.log.slice(-2), ['reply', 'close']); assert.equal(a.c.api._llm.start, null);
  assert.deepEqual((await run({ ...on }, { working: true })).log, ['open', 'scene-close']);
  const b = await run({ on: false, codex: true, registered: false, app: true }); assert.deepEqual(b.log, []); await b.click('link'); assert.deepEqual(b.log, ['set', 'reg']); assert.match(b.html(), /먼저 완전히 껐다 켜 주세요[\s\S]*Codex 새 대화 열기/); await b.click('open'); assert.equal(b.log.at(-1), 'open');
  const x = await run({ ...on }, { bad: true }); assert.match(x.log.join(), /open,copy \d+/); assert.match(x.html(), /Codex를 열지 못했어요\. 글을 복사해 뒀으니/);
});

test('지명 기본 = 부지명(작은 흰 글씨) — 자리는 점 아래, 경로·글자를 덮으면 위·오른쪽·왼쪽, 모양은 오갈 수 있다(12-25)', () => {
  const { api } = app(), s = { x: 500, y: 500, w: 40, h: 24 }, at = (walls, busy) => { const c = api.llmSubSpot(s, walls, busy); return c.ox + ',' + c.oy; };
  const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 }), below = box(492, 506, 508, 530), above = box(492, 470, 508, 494);
  assert.equal(at([], []), '0,16'); assert.equal(at([], [[500, 500, 3000]]), '0,16', '자기 점은 안 가린다'); assert.equal(at([], [[505, 515, 1000]]), '0,-16'); assert.equal(at([below, above], []), '29,0');
  assert.equal(at([below, above, box(510, 490, 560, 510)], []), '-29,0'); assert.equal(api.llmSubSpot({ ...s, y: 1070 }, [], []).oy, -16, '화면 밖으로 안 나간다');
  { const c = api.llmSubSpot(s, [box(478, 472, 522, 528)], []); assert.ok(c.r.x0 >= 522 || c.r.x1 <= 478 || c.r.y0 >= 528 || c.r.y1 <= 472, '점이 태풍 아이콘 밑이면 아이콘 밖으로'); }
  const style = new Function(html.match(/function typhoonPlaceStyle\(pl, sub\) \{[\s\S]*?\n\}/)[0] + '; return typhoonPlaceStyle;')();
  const p = { name: '도쿄', ox: 80, oy: -40, color: '#ff0000' }; style(p, true); assert.deepEqual({ ...p }, { name: '도쿄', ox: 0, oy: 16, color: '#FFFFFF', sub: 1 });
  style(p, false); assert.deepEqual({ ...p }, { name: '도쿄', color: '#009afa' });
  assert.match(html, /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); doAdd\(true\); \}/); assert.match(SRC, /small: p\.small == null \? !old : p\.small === true/);
  assert.match(html, /id="placeAddSub" class="pri"[^>]*>부지명<\/button><button id="placeAdd"/);
});

test('배선 — 데스크톱에서만 보이는 묶음, 부팅에서 연결, 메인·프리로드 이름, 설치판에 담김', () => {
  assert.match(html, /<div class="cfgGroup" id="cfgLlmGroup" hidden>[\s\S]{0,200}<div class="llmBox" id="llmBox"><\/div>/);
  assert.match(read('js/boot.js'), /^llmWire\(\);$/m);
  const pre = read('desktop/preload.js'), main = read('desktop/main.js');
  for (const n of ['llmState', 'llmSet', 'llmCodex', 'llmOpen', 'llmSaveImage', 'llmReply', 'onLlmCall', 'onLlmState']) { assert.ok(pre.includes(n + ':'), n); assert.ok(SRC.includes('.' + n), n); }
  assert.match(html, /<div class="cgsBody">\s*<!--[^>]*-->\s*<button type="button" class="cgsCodex" id="cgsCodex" hidden>[\s\S]{0,1400}Codex로 시작<\/span>\s*<\/button>\s*<section class="cgsPane cgsPaneRes"/); assert.match(html, /\.cgsCodex\[hidden\] \{ display: none; \}/);
  assert.match(main, /canOpen: \(\) => \(TEST_MODE \|\| INSTALL_TEST/); assert.match(main, /openUrl: \(u\) => \(TEST_MODE \|\| INSTALL_TEST \? console\.log/);   // 시험은 진짜 Codex 를 열지 않는다
  for (const n of ['wcg:llm-state', 'wcg:llm-set', 'wcg:llm-codex', 'wcg:llm-open', 'wcg:llm-save-image', 'wcg:llm-reply']) assert.ok(main.includes(`'${n}'`) && pre.includes(`'${n}'`), n);
  const B = require('../tools/build-installer.cjs'); for (const f of ['desktop/llm-link.js', 'desktop/llm-tools.js', 'desktop/helper/WeatherCG-LLM.exe']) assert.ok(B.REQUIRED.includes(f), f);
  assert.doesNotMatch(SRC, /\beval\(|new Function/);
});

test('지도 종류를 바꾸면 앞 지도의 범례가 남지 않는다(12-21)', () => {
  const s = html.slice(html.indexOf('function setStyle(name) {')), body = s.slice(0, s.indexOf('\n}'));
  assert.match(body, /renderLabels\(\);[^\n]*\n\s*renderVfBar\(\);/);
  assert.match(html, /return S\.style === 'warn' \|\| S\.style === 'warnsea' \? wrnLegendItems\(\) : \[\];/);
});
