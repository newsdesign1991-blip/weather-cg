// CG 종류(노말·VF·터치)를 바꾸면 라벨·산이 지도를 따라가고, 서울 지도도 그 CG 의 배치·자리를 갖는다(12-24 — 라벨이 화면 자리에 남아 엉뚱한 지역을 가리켰고, 서울은 VF 배경·제목이 뒤섞였다)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const js = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8').replace(/\r\n/g, '\n');
const cut = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return src.slice(i, j); };
const plain = (v) => JSON.parse(JSON.stringify(v));

function followCtx(S, rects) {
  const c = vm.createContext({ S, isTyphoon: () => !!S.ty, curStyle: () => ({ noInsets: !!S.noInsets }), renderLabels() {}, renderMtns() {}, itemRect: (k, id) => (rects ? rects(id, S) : null) });
  vm.runInContext(cut(js('labels-mountains.js'), 'const mapFrame = ', '// 앵커 -> 현재 지도') + ';this.api={mapFrame,labelsFollowMap,mapMover};', c); return c.api;
}
const CG = { x: 1228, y: 517, s: 0.906 }, VF = { x: 1479, y: 594, s: 0.646 };
const boxCG = () => ({ jeju: { box: [636, 819, 207, 132] } }), boxVF = () => ({ jeju: { box: [1154, 669, 135, 86] } });

test('라벨은 지도에서 보던 자리로 — 상자·지시선·섬 상자 안, 돌아오면 제자리', () => {
  const S = { res: '1920x1080', map: { ...CG }, insets: boxCG(), labels: [{ id: 'a', x: 1244, y: 487 }, { id: 'b', style: 'leader', x: 1428, y: 479, ax: 1423, ay: 591 }, { id: 'j', x: 740, y: 885 }], mtns: [{ id: 'm', x: 1300, y: 300 }, { id: 'n', x: 5, y: 5, anchor: { lon: 1 } }] };
  const was = plain(S.labels), A = followCtx(S), f0 = A.mapFrame();
  S.res = '1920x1080-vf'; Object.assign(S.map, VF); S.insets = boxVF(); assert.equal(A.labelsFollowMap(f0), 4);
  const k = VF.s / CG.s, at = (x, y) => [VF.x + (x - CG.x) * k, VF.y + (y - CG.y) * k], near = (a, b) => assert.ok(Math.abs(a - b) <= 0.11, `${a} ≈ ${b}`);
  near(S.labels[0].x, at(1244, 487)[0]); near(S.labels[0].y, at(1244, 487)[1]);
  near(S.labels[1].ax, at(1423, 591)[0]); near(S.labels[1].y - S.labels[1].ay, (479 - 591) * k);
  assert.ok(S.labels[2].x > 1154 && S.labels[2].x < 1289 && S.labels[2].y > 669 && S.labels[2].y < 755, '제주 라벨은 제주 상자 안에 그대로');
  assert.equal(S.mtns[1].x, 5, '지도에 붙인 산은 제 길로 따라가니 안 건드린다');
  const f1 = A.mapFrame(); S.res = '1920x1080'; Object.assign(S.map, CG); S.insets = boxCG(); A.labelsFollowMap(f1);
  S.labels.forEach((b, i) => { for (const p of ['x', 'y', 'ax', 'ay']) if (was[i][p] != null) near(b[p], was[i][p]); });
});
test('배경판 밖으로 나간 라벨은 안으로 밀고, 돌아올 때는 밀기 전 자리에서 — 사용자가 옮겼으면 옮긴 자리에서', () => {
  const rects = (id, S) => { const b = S.labels.find((v) => v.id === id); return { x0: b.x - 50, x1: b.x + 50, y0: b.y - 20, y1: b.y + 20 }; };
  const S = { res: '1920x1080', map: { ...CG }, insets: {}, vfBar: { x: 1118, y: 134, w: 705, h: 111 }, labels: [{ id: 'a', x: 1740, y: 500 }] }, A = followCtx(S, rects);
  const f0 = A.mapFrame(); S.res = '1920x1080-vf'; Object.assign(S.map, VF); A.labelsFollowMap(f0);
  assert.equal(S.labels[0].x, 1767, '오른쪽 끝(1823 - 6)에 맞춤');
  const f1 = A.mapFrame(), moved = plain(S.labels[0]); S.res = '1920x1080'; Object.assign(S.map, CG); A.labelsFollowMap(f1);
  assert.ok(Math.abs(S.labels[0].x - 1740) <= 0.11); assert.equal('pushed' in S.labels[0], false);
  Object.assign(S.labels[0], moved, { x: 1500 }); S.res = '1920x1080-vf'; Object.assign(S.map, VF); const f2 = A.mapFrame(); S.res = '1920x1080'; Object.assign(S.map, CG); A.labelsFollowMap(f2);
  assert.ok(Math.abs(S.labels[0].x - (CG.x + (1500 - VF.x) * CG.s / VF.s)) <= 0.11);
});
test('지도 자리가 그대로거나 태풍 지도면 라벨을 안 건드린다', () => {
  const S = { res: '1920x1080', map: { ...CG }, insets: boxCG(), labels: [{ id: 'a', x: 1, y: 2 }] }, A = followCtx(S);
  assert.equal(A.labelsFollowMap(A.mapFrame()), 0); const f = A.mapFrame(); Object.assign(S.map, VF); S.ty = 1; assert.equal(A.labelsFollowMap(f), 0); assert.deepEqual(plain(S.labels), [{ id: 'a', x: 1, y: 2 }]);
});
test('서울 지도 자리 — 노말 VF 는 배경판 안(제목 바 아래), 다른 CG 는 화면 안', () => {
  const S = { res: '1920x1080-vf', map: {}, vfBar: { x: 1118, y: 134, w: 705, h: 111 } }, c = vm.createContext({ S, window: { SEOUL_MAP: { bbox: [-549.1, -450, 549.1, 450] } } });
  vm.runInContext(cut(js('core.js'), 'function seoulView()', '// S.style이 없는 스타일을') + ';this.api={seoulView,seoulInView,setSeoulDefaultView};', c);
  const box = (v) => ({ x0: v.x - 549.1 * v.s, x1: v.x + 549.1 * v.s, y0: v.y - 450 * v.s, y1: v.y + 450 * v.s });
  let b = box(c.api.seoulView()); assert.ok(b.x0 >= 1118 && b.x1 <= 1823 && b.y0 >= 245 && b.y1 <= 926, JSON.stringify(b));
  c.api.setSeoulDefaultView(); assert.equal(c.api.seoulInView(), true); S.map.x = 960; assert.equal(c.api.seoulInView(), false, 'CG 자리 그대로면 기억하지 않는다');
  S.res = '1920x1080'; b = box(c.api.seoulView()); assert.ok(b.x0 >= 600 && b.x1 <= 1900 && b.y0 >= 0 && b.y1 <= 1080, JSON.stringify(b));
  S.res = '2158x1214'; b = box(c.api.seoulView()); assert.ok(b.x0 >= 700 && b.x1 <= 1720, '터치 — 한 줄 제목 끝(약 700)과 안 닿게 ' + JSON.stringify(b));
});
test('배선 — 저장한 서울 배치가 없을 때만 그 CG 의 기본 배치를 빌리고, 지도 고르기·밝기 단추는 안 빌린다', () => {
  const p = js('presets.js'); assert.match(p, /const lend = !own && isSeoul\(\) && !Object\.keys\(all\)\.some/); assert.match(p, /if \(lend\) setSeoulDefaultView\(\);/);
  assert.match(js('map-build.js'), /applied = applyPreset\(true\)/); assert.match(js('panels.js'), /if \(!applyPreset\(true\)\)/); assert.match(js('boot.js'), /else if \(slotReapply\) applyPreset\(true\)/);
  const g = js('cg-setup.js'); assert.match(g, /const frame = mapFrame\(\);\n\s+S\.res = k;/); assert.match(g, /labelsFollowMap\(frame\)/); assert.match(g, /S\.bg === 'bgVfDark'\) \{ S\.bg = 'bg'/);
});
