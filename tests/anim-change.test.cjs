// 색 바뀌기 애니메이션(12-24 — '송파 강남 서초 → 강동 … → 영등포 양천, 옅은 빨강에서 파란색으로, 나머지는 빨간색', 1초 동안 서서히) — js/anim-change.js(화면·타임라인·AE)·js/llm-anim.js(AI 명령)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { planCtx, aeCtx } = require('./tl-plan-ctx.cjs');
const js = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8').replace(/\r\n/g, '\n');
const plain = (v) => JSON.parse(JSON.stringify(v));
const PINK = '#FD978F', BLUE = '#0C46DC', RED = '#FA2E1E', YEL = '#FFCE00', BASE = '#3C4875';
const chg = (key, ids, start, o) => ({ id: 'k' + key, kind: 'chg', key, style: 'seoul', from: PINK, to: BLUE, sets: [{ name: ids[0] + '구', ids }], start, len: 0.8, ...o });
const SEOUL = (tracks, F) => ({ style: 'seoul', res: '1920x1080', base: BASE, texts: [], labels: [], mtns: [], insets: {}, map: { x: 0, y: 0, s: 1 }, fillsByStyle: { seoul: F || { 송파: BLUE, 강동: BLUE, 은평: RED } }, anim: { dur: 6, fps: 29.97, reveal: 'dissolve', tracks } });

test('멈춘 화면은 마지막 색, 처음에 들어오는 칠은 바뀌기 전 색 — 다시 칠하거나 지운 구역은 빠진다', () => {
  const S = SEOUL([chg('a', ['송파'], 2), chg('b', ['강동'], 3, { from: null })]), c = planCtx(S);
  assert.deepEqual(plain(c.chgBaseFills()), { 송파: PINK, 은평: RED }, '바탕에서 나오는 강동은 처음 칠에 없다'); assert.equal(c.chgPlan().size, 2);
  c.fills().송파 = YEL; delete c.fills().강동; assert.equal(c.chgPlan().size, 0); assert.deepEqual(plain(c.chgBaseFills()), { 송파: YEL, 은평: RED });
  S.style = 'sgg'; assert.equal(c.chgPlan().size, 0, '다른 지도에서는 없다');
});
test('t초의 색 — 앞 색은 제 칠과 함께 들어오고, 바뀐 뒤엔 새 색, 두 번 바뀌면 이어서', () => {
  const S = SEOUL([chg('a', ['송파'], 2), chg('b', ['송파'], 4, { to: YEL })], { 송파: YEL }), c = planCtx(S);
  Object.assign(c, { easeOut: (v) => v, easeChg: (v) => v, trackProg: (tr, t) => Math.max(0, Math.min(1, (t - tr.start) / tr.len)), mixHex: (a, b, p) => (p <= 0 ? a : p >= 1 ? b : `${a}>${b}@${p.toFixed(2)}`) });
  const at = (t, p) => c.chgFillAt(c.chgPlan().get('송파'), t, { [PINK]: p });
  assert.equal(at(0, 0), BASE); assert.equal(at(1, 0.5), `${BASE}>${PINK}@0.50`); assert.equal(at(1.9, 1), PINK); assert.equal(at(2.4, 1), `${PINK}>${BLUE}@0.50`); assert.equal(at(3, 1), BLUE); assert.equal(at(4.4, 1), `${BLUE}>${YEL}@0.50`); assert.equal(at(9, 1), YEL);
  S.anim.tracks[0].start = 6; assert.equal(at(5, 1), YEL, '막대를 끌어 순서가 뒤바뀌어도 마지막 색은 그대로'); assert.equal(at(9, 1), YEL);
});
test('자동 구성 — 앞 색·나머지 칠에 트랙이 생기고 새 색 칠 트랙은 없다, 라벨은 제 지역이 바뀔 때, 색 바뀌기는 그대로', () => {
  const S = SEOUL([chg('a', ['송파'], 2.5), chg('b', ['강동'], 4)]); S.labels = [{ id: 'x1', txt: '강동구', fill: BLUE }, { id: 'x2', title: '송파', txt: '3.1%', fill: BLUE }, { id: 'x3', txt: '은평구', fill: RED }];
  const c = planCtx(S), p = c.autoTrackPlan(), of = (k, key) => p.tracks.find((x) => x.kind === k && x.key === key);
  assert.deepEqual(plain(p.tracks.filter((x) => x.kind === 'fill').map((x) => x.key)), [PINK, RED]);
  assert.ok(Math.abs(of('label', 'x1').start - 4) < 0.02); assert.ok(Math.abs(of('label', 'x2').start - 2.5) < 0.02); assert.equal(of('label', 'x3').start, of('fill', RED).start);
  assert.equal(of('chg', 'a'), S.anim.tracks[0]); assert.equal(c.animTouchedCount(p), 0); assert.ok(p.dur >= 4.8);
  c.status = () => {}; S.anim.tracks = [...p.tracks.filter((x) => x.kind === 'chg'), { kind: 'fill', key: PINK, start: 1, len: 1 }]; c.dropStaleTracks(); assert.equal(S.anim.tracks.length, 3, '앞 색은 지도에 없는 색이지만 옛 트랙이 아니다');
});
test('타임라인 — 색 바뀌기 줄은 칠 위(뒤에 바뀌는 것이 위), 다시 칠하면 흐린 줄 / AE 에도 같은 순서·시간으로', async () => {
  const S = SEOUL([chg('a', ['송파'], 2), chg('b', ['강동'], 3), { id: 'f', kind: 'fill', key: PINK, start: 1, len: 0.8 }]), c = planCtx(S), L = c.tlLayerPlan({});
  assert.deepEqual(plain(L.filter((x) => x.kind === 'chg' || x.kind === 'fill').map((x) => x.kind + ':' + x.key)), ['chg:b', 'chg:a', 'fill:' + RED, 'fill:' + PINK]);
  assert.match(L.find((x) => x.key === 'b').name, /색 바뀜 · 강동구/); assert.ok(['a', 'b'].every((k) => !L.find((x) => x.key === k).diff.length), 'AE 도 화면과 같다');
  const A = aeCtx(SEOUL(plain(S.anim.tracks))), spec = await A.send(), lay = spec.layers.filter((x) => /색칠|색바뀜/.test(x.name)), pic = lay.map((x) => A.caps.frames[+x.file.match(/\d+/)[0]]);
  assert.deepEqual(plain(pic), ['fill:' + PINK, 'fill:' + RED, 'chg:a', 'chg:b']); assert.equal(lay[2].fade.start, 2); assert.equal(lay[2].fade.len, 0.8); assert.deepEqual(plain(lay[2].fade.ease), [33.33, 33.33], '색 바뀌기 = Easy Ease'); assert.notDeepEqual(plain(lay[0].fade.ease), plain(lay[2].fade.ease));
  c.fills().강동 = YEL; const g = c.tlLayerPlan({}).find((x) => x.key === 'b'); assert.equal(g.gone, true); assert.equal(g.note, '색을 다시 칠함');
});

// ---- AI 명령 ----
function ai(F, more) {
  const S = { ...SEOUL([], F), legend: null }, c = planCtx(S), LL = js('llm-link.js'), i = LL.indexOf('const LLM_COLORS'), Z = (id, gu) => ({ id, sido: '서울', gu, zone: id });
  const zones = [Z('잠실동', '송파구'), Z('가락동', '송파구'), Z('역삼동', '강남구'), Z('천호동', '강동구'), Z('불광동', '은평구')], undo = [];
  Object.assign(c, { LLM_CMDS: {}, undo, llmNeedScene() {}, llmZones: () => zones, wrnOverlapPlan: () => ({}), wrnColorOf: () => null, hex: (t) => (/^#[0-9a-f]{6}$/i.test(t) ? t.toUpperCase() : null), pushUndo: () => undo.push(1), taGridShown: () => false, $: () => null, zoneEls: new Map(), hasAnim: () => S.anim.tracks.length > 0, animPlay: () => undo.push('play'), RAMPS: [], ...more });
  for (const f of ['renderFills', 'renderLabels', 'renderLegend', 'refreshPanel', 'buildTimeline', 'tlRefreshPreview']) c[f] = () => {};
  const fns = ['llmResolve', 'llmColor', 'llmMainColor', 'llmInk'].map((n) => LL.slice(LL.indexOf(`function ${n}(`), LL.indexOf('\n}', LL.indexOf(`function ${n}(`)) + 2)).join('\n'), one = (n) => LL.match(new RegExp(`\\nconst ${n} = .*`))[0];
  vm.runInContext(LL.slice(i, LL.indexOf('\n', LL.indexOf('const LLM_SIDO ='))) + ['llmNorm', 'llmStem', 'llmCut', 'llmZoneName'].map(one).join('') + '\nfunction llmSidoOf(n){return n==="서울"?"서울":"";}function llmSeaOf(){return [];}\n' + fns + '\n' + js('llm-anim.js').replace("'use strict';", ''), c);
  return { S, c, undo, run: (n, a) => plain(c.LLM_CMDS[n](a)) };
}
test('animate_colors — 순서대로·나머지 색·마지막 색이 칠해짐·되돌리기 한 칸, 모르는 지역이 있으면 아무것도 안 바꾼다', () => {
  const { S, c, undo, run } = ai({});
  S.labels = [{ id: 'x1', txt: '송파구', fill: PINK, txtCol: '#000000' }];
  const r = run('animate_colors', { steps: [{ regions: ['송파', '강남'] }, { regions: ['강동구'] }], from: '옅은 빨강', to: '파랑', effect: 'spread', rest_color: '빨강' });
  assert.deepEqual(plain(c.fills()), { 잠실동: BLUE, 가락동: BLUE, 역삼동: BLUE, 천호동: BLUE, 불광동: RED }); assert.equal(undo.length, 1);
  assert.deepEqual(r.color_changes.map((x) => [x.regions.join(), x.from, x.to]), [['송파구,강남구', PINK, BLUE], ['강동구', PINK, BLUE]]); assert.ok(r.color_changes.every((x) => Math.abs(x.end - x.start - 1) < 0.03), '한 번에 1초 — 옛 말(effect spread)이 와도 서서히');
  const fills = S.anim.tracks.filter((x) => x.kind === 'fill'); assert.ok(r.color_changes[0].start > Math.max(...fills.map((x) => x.start + x.len)), '앞 색이 다 들어온 뒤부터');
  assert.ok(Math.abs(r.color_changes[1].start - r.color_changes[0].end - 0.3) < 0.05); assert.ok(r.duration >= r.color_changes[1].end + 1.4);
  assert.equal(S.labels[0].fill, BLUE); assert.equal(S.labels[0].txtCol, '#FFFFFF');
  const was = JSON.stringify(S); assert.throws(() => c.LLM_CMDS.animate_colors({ steps: [{ regions: ['송파', '강북랜드'] }], to: '파랑' }), /강북랜드/); assert.throws(() => c.LLM_CMDS.animate_colors({ steps: [{ regions: ['송파'] }], to: '무지개' }), /색을 알 수 없어요/); assert.equal(JSON.stringify(S), was); assert.equal(undo.length, 1);
});
test('animate_colors — 앞 색을 안 말하면 지금 칠한 색에서, 두 번 바뀌는 곳은 앞 step 의 색에서, 동시에·시각 지정', () => {
  const { run, S } = ai({ 잠실동: YEL, 가락동: YEL });
  const r = run('animate_colors', { steps: [{ regions: ['송파구'], to: '파랑' }, { regions: ['강남구'], to: '빨강', with_previous: true, length: 2 }, { regions: ['송파구'], to: '빨강', start: 7 }], gap: 1 });
  assert.deepEqual(r.color_changes.map((x) => [x.from, x.to]), [[YEL, BLUE], ['바탕', RED], [BLUE, RED]]); assert.equal(r.color_changes[0].start, r.color_changes[1].start); assert.ok(Math.abs(r.color_changes[2].start - 7) < 0.03);
  assert.equal(S.anim.tracks.filter((x) => x.kind === 'chg').length, 3); run('animate_colors', { steps: [{ regions: ['강동구'], to: '파랑' }] }); assert.equal(S.anim.tracks.filter((x) => x.kind === 'chg').length, 1, '부를 때마다 새로');
});
test('set_animation — 두 배 느리게는 첫 멈춤을 두고 늘리고, 끝 여유도 남긴다 / 지우기 / 없는 것 재생', () => {
  const { run, S, c } = ai({ 불광동: RED });
  run('animate_colors', { steps: [{ regions: ['송파구'], from: '옅은 빨강', to: '파랑' }] }); const a = S.anim.tracks.map((x) => [x.start, x.len]), first = Math.min(...a.map((x) => x[0]));
  run('set_animation', { action: 'adjust', speed: 0.5 }); S.anim.tracks.forEach((x, i) => { assert.ok(Math.abs(x.start - (first + (a[i][0] - first) * 2)) < 0.03); assert.ok(Math.abs(x.len - a[i][1] * 2) < 0.05); });
  assert.match(run('set_animation', { action: 'adjust', duration: 2 }).warning, /잘려요/);
  run('set_animation', { action: 'clear' }); assert.equal(S.anim.tracks.length, 0); assert.throws(() => c.LLM_CMDS.set_animation({ action: 'clear' }), /지울 애니메이션이 없어요/); assert.equal(c.fills().잠실동, BLUE, '칠은 그대로');
});
test('색 이름 — 옅은·연·진한', () => {
  const { c } = ai({}); const col = (v) => vm.runInContext(`llmColor(${JSON.stringify(v)})`, c);
  assert.equal(col('옅은 빨강'), PINK); assert.equal(col('연한 빨간색'), PINK); assert.equal(col('연빨강'), PINK); assert.equal(col('연두'), '#9BD64A'); assert.equal(col('진한 파랑'), '#082E8F'); assert.equal(col('옅은 무지개'), null);
});
