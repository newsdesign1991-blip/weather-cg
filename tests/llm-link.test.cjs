// AI 연결(Codex) 웹앱 쪽 — js/llm-link.js: 명령 이름이 desktop/llm-tools.js 와 같은지, 지역 이름·색 알아듣기, 되돌리기 한 칸, 설정 메뉴 글, 배선.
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
const SRC = read('js/llm-link.js');

// 앱의 나머지는 가짜로 — 이 파일이 하는 일만 본다
function app(more) {
  const undoStack = [], log = [];
  const c = {
    window: {}, console, setTimeout, Promise, S: { style: 'sgg', res: '1920x1080', texts: [] }, undoStack, redoStack: [], MAP: { styles: {}, sea: [] },
    $: () => null, hex: (t) => (/^#[0-9a-f]{6}$/i.test(t) ? t.toUpperCase() : null), wrnColorOf: (w, l) => ({ '폭염경보': '#FA2E1E', '풍랑주의보': '#A9EFB0' })[w + l] || null,
    startScreenOn: () => false, closeBusyWhat: () => '', painting: false, brushStroke: null, animPlaying: false, animT: null, updateUndoBtns: () => log.push('btns'),
    TA_DATE_RE: /^(오늘|내일|모레|\d+일)/, AUTO_TITLE_RE: /강수량|기온|적설/, AUTO_UNIT_RE: /^단위/, pushUndo: () => undoStack.push({ n: undoStack.length }), renderTexts: () => log.push('texts'), refreshPanel: () => {}, log, ...more,
  };
  vm.createContext(c); vm.runInContext(SRC + '\n;this.api = { LLM_CMDS, LLM_READ, llmResolve, llmColor, llmRun, llmMenuHTML, llmZones, llmTextOf };', c);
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

test('배선 — 데스크톱에서만 보이는 묶음, 부팅에서 연결, 메인·프리로드 이름, 설치판에 담김', () => {
  assert.match(html, /<div class="cfgGroup" id="cfgLlmGroup" hidden>[\s\S]{0,200}<div class="llmBox" id="llmBox"><\/div>/);
  assert.match(read('js/boot.js'), /^llmWire\(\);$/m);
  const pre = read('desktop/preload.js'), main = read('desktop/main.js');
  for (const n of ['llmState', 'llmSet', 'llmCodex', 'llmSaveImage', 'llmReply', 'onLlmCall', 'onLlmState']) { assert.ok(pre.includes(n + ':'), n); assert.ok(SRC.includes('.' + n), n); }
  for (const n of ['wcg:llm-state', 'wcg:llm-set', 'wcg:llm-codex', 'wcg:llm-save-image', 'wcg:llm-reply']) assert.ok(main.includes(`'${n}'`) && pre.includes(`'${n}'`), n);
  const B = require('../tools/build-installer.cjs'); for (const f of ['desktop/llm-link.js', 'desktop/llm-tools.js', 'desktop/helper/WeatherCG-LLM.exe']) assert.ok(B.REQUIRED.includes(f), f);
  assert.doesNotMatch(SRC, /\beval\(|new Function/);
});

test('지도 종류를 바꾸면 앞 지도의 범례가 남지 않는다(12-21)', () => {
  const s = html.slice(html.indexOf('function setStyle(name) {')), body = s.slice(0, s.indexOf('\n}'));
  assert.match(body, /renderLabels\(\);[^\n]*\n\s*renderVfBar\(\);/);
  assert.match(html, /return S\.style === 'warn' \|\| S\.style === 'warnsea' \? wrnLegendItems\(\) : \[\];/);
});
