// 서울 지도에서는 지도에 고정한 산(anchor — 위경도·제주 인셋)을 숨긴다(12-24 — 한라산·강원 산지 ▲ 가 서울 왼쪽 아래 같은 엉뚱한 자리에 남았다).
// 자료는 그대로 두어 전국 지도로 돌아오면 다시 보이고, 서울에서 직접 놓은(anchor 없는) 산은 그대로다. 화면·추출·영상·타임라인·AE·산 목록이 한 기준(js/core.js mtnHere·shownMtns)을 쓴다.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const { planCtx, aeCtx, html, fnSrc, constSrc } = require('./tl-plan-ctx.cjs');
const plain = (v) => JSON.parse(JSON.stringify(v));
const RED = '#FA2E1E', BLUE = '#2255FF', GREEN = '#12A62B';
const work = (style, over) => Object.assign({
  style, res: '1920x1080', base: '#959EBA', map: { x: 1130, y: 540, s: 0.9 }, insets: { jeju: { box: [636, 819, 207, 132] } }, legend: { on: 0 }, texts: [], labels: [],
  fillsByStyle: { sgg: { a: RED }, seoul: { b: RED } },
  mtns: [{ id: 'halla', txt: '한라산', col: BLUE, size: 71, op: 90, x: 740, y: 906, anchor: { inset: 'jeju' } }, { id: 'gw', txt: '강원', col: GREEN, size: 90, op: 90, x: 1300, y: 300, anchor: { lon: 128.15, lat: 37.93 } },
    { id: 'free', txt: '남산', col: BLUE, size: 34, op: 90, x: 1100, y: 600 }, { id: 'off', txt: '끔', col: BLUE, size: 34, op: 90, x: 5, y: 5, off: 1 }],
  anim: { dur: 6, fps: 29.97, reveal: 'dissolve', blindSize: 8, blindAngle: -45, cam: { keys: [] }, tracks: [
    { id: 'k1', kind: 'fill', key: RED, start: 1, len: 0.8 }, { id: 'k2', kind: 'mtn', key: 'halla', start: 3, len: 1 }, { id: 'k3', kind: 'mtn', key: 'free', start: 1.5, len: 0.5 }] },
}, over);
// 화면·목록·추출 함수를 가짜 DOM 으로
function drawCtx(S) {
  const node = (tag, a) => ({ tag, a: a || {}, kids: [], style: {}, textContent: '', set innerHTML(h) { this.html = h; }, append(...k) { this.kids.push(...k); }, querySelector() { return (this.nm ||= node('nm')); } });
  const els = {}, $ = (s) => (els[s] ||= Object.defineProperty(node(s), 'textContent', { set() { this.kids.length = 0; this.html = ''; } }));
  const said = [], c = planCtx(S);
  Object.assign(c, { $, el: node, document: { createElement: node }, sel: [], isSel: () => false, bumpMapContent() {}, projLL: () => [100, -200], pushUndo() {}, status: (m) => said.push(m), exportLayerInk: () => false });
  vm.runInContext(constSrc('mtnK') + constSrc('newMtn').replace(/\{$/, '{}, o);') + '\n' + ['mtnPath', 'mtnAnchorXY', 'renderMtns', 'addMtnPreset', 'buildMtnList', 'exportWhyNot'].map(fnSrc).join('\n'), c);
  return { c, said, drawn: () => { c.renderMtns(); return $('#L_mtn').kids.map((g) => g.a['data-id']); }, listed: () => { c.buildMtnList(); return $('#mtnList').kids.map((d) => d.nm.textContent); }, empty: () => $('#mtnList').html };
}

test('화면·목록·추출 — 서울이면 고정 산만 빠지고, 전국으로 돌아오면 자료 그대로 다시 보인다', () => {
  const S = work('sgg'), D = drawCtx(S);
  assert.deepEqual(D.drawn(), ['halla', 'gw', 'free']); assert.deepEqual(D.listed(), ['한라산', '강원', '남산', '끔']);
  const was = plain(S.mtns);
  S.style = 'seoul'; Object.assign(S.map, { x: 900, y: 400, s: 0.8 });
  assert.deepEqual(D.drawn(), ['free']); assert.deepEqual(D.listed(), ['남산', '끔'], '끈 산은 목록에 남는다(다시 켤 수 있게)');
  assert.deepEqual(plain(S.mtns), was, '서울에서 그려도 고정 산의 자료·자리를 안 건드린다'); assert.equal(D.c.exportWhyNot('mtn'), '');
  S.mtns = S.mtns.filter((m) => m.anchor); assert.deepEqual(D.drawn(), []); assert.deepEqual(D.listed(), []); assert.match(D.empty(), /산 표시가 없습니다/);
  assert.equal(D.c.exportWhyNot('mtn'), '산 표시가 없어요', '고정 산만 있으면 서울에선 뽑을 산이 없다(빈 PNG 방지)');
  S.style = 'sgg'; Object.assign(S.map, { x: 1130, y: 540, s: 0.9 }); assert.deepEqual(D.drawn(), ['halla', 'gw']); assert.equal(D.c.exportWhyNot('mtn'), '');
});
test('빠른 배치(강원·제주)는 서울에서 안 보이는 산을 만들지 않고 알린다', () => {
  const S = work('seoul'), D = drawCtx(S), n = S.mtns.length;
  D.c.addMtnPreset({ label: '제주', size: 71, anchors: [{ inset: 'jeju' }] });
  assert.equal(S.mtns.length, n); assert.match(D.said[0], /제주 산은 서울 지도에 자리가 없습니다/);
});
test('타임라인 — 서울이면 고정 산 줄이 없고 그 타이밍은 지우지 않는다, 자동 구성도 보이는 산만', () => {
  const rows = (S) => [...planCtx(S).tlLayerPlan()], ids = (r) => r.filter((L) => L.kind === 'mtn' && !L.gone).map((L) => L.key);
  assert.deepEqual(ids(rows(work('sgg'))), ['free', 'gw', 'halla']);
  const S = work('seoul'), r = rows(S); assert.deepEqual(ids(r), ['free']);
  const gone = r.filter((L) => L.gone); assert.deepEqual(gone.map((L) => [L.key, L.note]), [['halla', '이 지도엔 없음']]); assert.equal(S.anim.tracks.length, 3);
  const auto = (style) => [...planCtx(work(style)).autoTrackPlan().tracks].filter((t) => t.kind === 'mtn').map((t) => t.key);
  assert.deepEqual(auto('sgg'), ['halla', 'gw', 'free']); assert.deepEqual(auto('seoul'), ['free']);
  S.mtns = S.mtns.filter((m) => m.anchor); assert.ok(!rows(S).some((L) => L.id === 'st:mtnBase'), '보일 산이 없으면 산(바탕) 줄도 없다');
});
test('AE — 서울이면 고정 산 레이어를 안 보내고, 블라인드 타이밍도 숨은 산에 끌려가지 않는다', async () => {
  const cam = { keys: [{ id: 'c1', t: 0, x: 1130, y: 540, s: 0.9 }, { id: 'c2', t: 3, x: 1000, y: 500, s: 1.2 }] };
  const baked = async (S) => { const A = aeCtx(S); assert.ok(await A.send()); return A.caps.frames.filter((f) => /^mtn/.test(f)); };
  assert.deepEqual(await baked(work('seoul')), ['mtnBase', 'mtn:free']);
  const c1 = work('seoul'); c1.anim.cam = cam; assert.deepEqual(await baked(c1), ['mtnBase@free', 'mtn:free']);
  const c2 = work('sgg'); c2.anim.cam = cam; assert.deepEqual(await baked(c2), ['mtnBase@free', 'mtnBase@halla', 'mtnBase@gw', 'mtn:halla', 'mtn:gw', 'mtn:free']);
  const span = (style) => { const S = work(style); return [...aeCtx(S).ctx.aeBlindMtnSpan(S.mtns[2], S.anim.tracks)]; };   // 남산·한라산은 같은 색 — 화면은 같은 색 산을 가장 늦은 막대로 연다
  assert.deepEqual(span('sgg'), [3, 4]); assert.deepEqual(span('seoul'), [1.5, 2]);
});
test('배선 — 영상 블라인드 두 길도 보이는 산만, 지도를 바꾸면 자리 없는 산은 선택에서 빠지고 목록을 다시 만든다', () => {
  const f = html.slice(html.indexOf('let blindProg = null'), html.indexOf('blindProg = prog; blindIdx = idx;'));
  assert.equal((f.match(/for \(const m of shownMtns\(\)\)/g) || []).length, 2); assert.doesNotMatch(f, /S\.mtns/);
  const s = fnSrc('setStyle'); assert.match(s, /S\.style = name;\n  sel = sel\.filter\(\(s\) => s\.kind !== 'mtn' \|\| mtnHere\(itemOf\(s\) \|\| \{\}\)\)/); assert.match(s, /refreshPanel\(\); renderAll\(\);/);
});
