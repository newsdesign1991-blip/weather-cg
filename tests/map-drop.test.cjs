// 불러와 칠할 때 작업창 물결(js/map-drop.js — Graph CG NameDrop 셰이더, 10-27): 쓰는 곳 배선·누른 버튼 쪽에서 시작·바뀐 것 없으면 안 함·웹판은 칠만·메인 찍기 처리기
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const src = read('js/map-drop.js');

test('불러오기 끝(특보·생활기상·미세먼지 농도·예보)은 칠하기 직전에 찍고(누른 버튼과 함께), 칠한 직후 같은 작업 안에서 물결', () => {
  const dl = read('js/data-load.js');
  const shots = [...dl.matchAll(/const shot = await mapDropShot\('(#\w+)'\);[^\n]*\n\s+if \(stale\(\)\) return null;\n\s+if \(S\.style !== st\) \{ showDataResult\(st, \{ kind: 'moved' \}\)/g)].map((m) => m[1]);
  assert.deepEqual(shots, ['#lifeFetch', '#dustFetch', '#dfcFetch']);
  assert.equal((dl.match(/dataAfterPaint\(st\);\n\s+mapDropGo\(shot\);\n\s+ok = true;/g) || []).length, 3);
  const wl = read('js/warnings-load.js');
  assert.match(wl, /const shot = await mapDropShot\('#wrnFetch'\);[^\n]*\n\s+if \(stale\(\)\) return \(ok = null\);/);
  assert.match(wl, /ok = applyWrn\(t, keepSel, 'fetch', extra\);\n\s+mapDropGo\(shot\);/);
  const w = read('js/wiring.js');
  for (const re of [/#wrnApply'\)\.onclick = \(\) => mapDrop\(\(\) => applyWrn\(\$\('#wrnPaste'\)\.value, null, 'paste'\), '#wrnApply'\);/,
    /#fctApply'\)\.onclick = \(\) => mapDrop\(\(\) => applyFct\(\$\('#fctPaste'\)\.value\), '#fctApply'\);/,
    /#bulApply'\)\.onclick = \(\) => mapDrop\(\(\) => applyBulletin\(\$\('#bulPaste'\)\.value\), '#bulApply'\);/,
    /#bulPaintPick'\)\.onclick = \(\) => mapDrop\(bulPaintPick, '#bulPaintPick'\);/]) assert.match(w, re);
});

test('찍기 못 하면(웹판) 칠만, 바뀐 것 없거나 작업창 자리가 바뀌면 덮개 안 깖', async () => {
  const added = [];
  const ctx = { window: {}, document: { hidden: false, body: { appendChild: (e) => added.push(e) }, createElement: () => ({ style: {}, setAttribute() {}, remove() {} }) },
    $: () => null, fxReduced: () => false, animPlaying: false, _exportingFrames: false, _workRev: 1, console };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.api = { mapDrop, mapDropGo, mapDropShot };', ctx);
  assert.equal(await ctx.api.mapDropShot('#x'), null, 'wcgDesktop.capture 없음 = null');
  assert.equal(await ctx.api.mapDrop(() => 42, '#x'), 42, 'fn 반환값 그대로');
  assert.equal(ctx.api.mapDropGo(null), false);
  assert.equal(ctx.api.mapDropGo({ rev: 1, key: '' }), false, '_workRev 그대로 = 칠한 것 없음');
  assert.equal(ctx.api.mapDropGo({ rev: 0, key: '0,0,10,10' }), false, '작업창 자리를 못 찾으면 안 함');
  assert.equal(added.length, 0);
});

test('물결은 누른 버튼 쪽 가장자리에서 — 사이드바 버튼이면 왼쪽(버튼 높이), 멀리서 닿으면 고리가 구석까지 가게 길어짐', () => {
  const ctx = { $: () => null, Math };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.api = { mdOrigin, mdEndFor, MD_END };', ctx);
  const r = { x: 460, y: 250, w: 870, h: 490 };
  const btn = (x, y) => ({ getBoundingClientRect: () => ({ left: x - 10, right: x + 10, top: y - 5, bottom: y + 5, width: 20 }) });
  const L = ctx.api.mdOrigin(btn(240, 380), r);   // 왼쪽 사이드바, 작업창 위쪽 1/4쯤
  assert.equal(L.o[0], 0.04); assert.ok(L.o[1] > 0.7 && L.o[1] < 0.8, '왼쪽 약간 위'); assert.deepEqual(Array.from(L.n), [1, 0]);
  const R = ctx.api.mdOrigin(btn(1700, 500), r);   // 오른쪽에 붙인 사이드바
  assert.equal(R.o[0], 0.96); assert.deepEqual(Array.from(R.n), [-1, 0]);
  assert.deepEqual(Array.from(ctx.api.mdOrigin(null, r).o), [0.5, 0.96], '버튼·사이드바 없으면 원본 그대로 위 가운데');
  const top = ctx.api.mdEndFor([0.5, 0.96], 16 / 9);
  assert.equal(top, ctx.api.MD_END, '위 가운데 = 원본 길이');
  assert.ok(ctx.api.mdEndFor([0.5, 0.7], 0.44, 0) < 0.4, '사이드바(최소 없음) = 고리가 구석까지 지나가는 만큼만');
  assert.ok(ctx.api.mdEndFor([0.04, 0.04], 16 / 9) > top, '구석에서 닿으면 더 길게');
  assert.match(src, /function mdBounce\(stage, og, r\)/);
  assert.match(src, /mdBounce\(stage, og, r\); return d\.play\(\);/, '튕김은 고리가 퍼지기 시작할 때');
});

test('유리 왜곡(10-28): 고리 전체가 옛 화면 위에서 굴절(새 화면 경계는 고리 뒤)·색 분광·흰 빛', () => {
  assert.match(src, /float bnd = front \* mix\(1\., \.7, clamp\(fall, 0\., 1\.\)\);\s+float mixNew = smoothstep\(bnd \+ \.041, bnd - \.06, L\);/, '새 화면 경계 = 닿는 곳 가까이 고리 뒤, 먼 쪽은 한가운데');
  assert.match(src, /vec3 o = glassS\(uOld, uv, bo, R\);/);
  assert.match(src, /\* \(bd - \.2 \* bd2\) \* uWarp;/);
  assert.match(src, /return \{ glow: \[1, 1, 1\], glowA: MD_GLOW_A, glowK: MD_GLOW_K \};/);
  assert.match(src, /const P0 = 0\.1, sp = speed \|\| 0\.75, dur = end \/ sp \* 3 \* \(1 - P0\);/, '가장 빠른 순간 < 1.0.9 빠르기(너무 빠름 → 원래 속도로 → 더 느리게)');
  assert.match(src, /draw\(end \* easeOut\(P0 \+ \(1 - P0\) \* p\), /, '고리 빠르기 = 앱 공통 속도 텐션(js/anim.js easeOut), 거의 안 움직이는 맨 앞은 건너뜀(바로 시작)');
});

test('[통보문 불러오기] 사이드바 물결(10-28): 결과 보이기 직전 찍고, 보인 뒤 버튼 가운데서 — 물결 나면 도착 효과 대신, 웹판은 그대로', async () => {
  const f = read('js/bulletin-load.js');
  // 누르자마자(10-28 '바로 시작'): 찍고 → '불러오는 중' → 물결. 결과는 늘 하던 도착 효과
  assert.match(f, /const shot = await panelDropShot\(ev && ev\.detail > 0 && \(ev\.clientX \|\| ev\.clientY\) \? \{ x: ev\.clientX, y: ev\.clientY \} : '#bulLoad'\);\n\s+if \(stale\(\)\) return null;\n\s+showBulResult\(\{ kind: 'busy', src: 'fetch' \}\);/, '중심 = 누른 자리(키보드·다시 시도면 버튼 가운데)');
  assert.match(src, /const cx = pt \? f\.x : on \?/);
  // 저사양: 늦으면 흐림 표본 빼고 → 그래도 늦으면 마무리로, 찍기 0.35초 넘으면 효과 없이
  assert.match(src, /avg = avg \? avg \* 0\.75 \+ dt \* 0\.25 : dt;/, '최근 프레임 평균(크로미움은 늦으면 33·50ms 번갈아)');
  assert.match(src, /if \(!lite && n > 4 && avg > 0\.03\) \{ lite = true; since = 0; gl\.uniform1f\(uTaps, 0\); \}/);
  assert.match(src, /else if \(lite && \+\+since > 6 && avg > 0\.038\) u = Math\.max\(u, dur \* 0\.78\);/);
  assert.match(src, /Promise\.race\(\[d\.capture\([^\n]+setTimeout\(res, 350, null\)\)\]\)/);
  assert.match(f, /fxBusy\(fx, true, \{ lines: 3, maxMs: 90000 \}\);\n\s+panelDropGo\(shot\);/);
  assert.match(f, /const shown = bulShowPage\(page, 'fetch'\);\n\s+if \(shown\) got = page\.kind;/);
  assert.match(src, /mdPress\(p, cv, r\); return d\.play\(sp\);/, '사이드바 살짝 눌림 — 고리와 같이');
  assert.match(src, /p\.animate\(keys, \{ duration: 700 \}\);[\s\S]{0,200}cv\.animate\(keys, \{ duration: 700 \}\);/, '덮개도 같은 키로 같이 눌림');
  assert.match(src, /fall = 1\.05 - clamp\(dot\(uN, uN\) > \.5 \? dot\(uv - uO, uN\) : L, 0\., 1\.\);/, '버튼 가운데(uN 0)면 거리로 옅어짐');
  assert.match(src, /const og = \{ o: \[[^\n]+\], n: \[0, 0\] \};/);
  assert.match(src, /mdCreate\(cv, shot, \{ reveal: true, origin: og, minEnd: 0 \}\)/);
  assert.match(src, /const er = mdRect\(\), sp = 0\.75 \* \(er \? er\.h : r\.h\) \/ r\.h;/, '작업창과 같은 픽셀 빠르기');
  assert.match(src, /d\.play\(sp\)/);
  const ctx = { window: {}, document: { hidden: false }, $: () => null, fxReduced: () => false, animPlaying: false, _exportingFrames: false, _workRev: 1, console };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.api = { panelDropShot, panelDropGo };', ctx);
  assert.equal(await ctx.api.panelDropShot('#bulLoad'), null, 'wcgDesktop.capture 없음 = null');
  assert.equal(ctx.api.panelDropGo(null), false);
  assert.equal(ctx.api.panelDropGo({ key: '0,0,10,10' }), false, '사이드바 자리를 못 찾으면 안 함');
});

test('끝낼 때 덮개를 먼저 치우고 GPU 정리(loseContext)는 나중에 — 붙은 채로 끄면 한 프레임 흰 덮개(10-28 깜빡임)', () => {
  assert.equal((src.match(/end\(\) \{ cv\.remove\(\); d\.stop\(\);/g) || []).length, 2, '작업창·사이드바 둘 다 치우고 → 정리');
  assert.doesNotMatch(src, /d\.stop\(\); cv\.remove\(\)/);
  assert.match(src, /stop\(\) \{\n\s+if \(stopped\) return; stopped = true; cancelAnimationFrame\(raf\);\n\s+setTimeout\(\(\) => \{ try \{ const x = gl\.getExtension\('WEBGL_lose_context'\); if \(x\) x\.loseContext\(\); \}/);
});

test('메인 찍기 처리기는 메인 창 주 프레임만, 사각형은 정수·최소 크기, 너무 크면 줄임', () => {
  const m = read('desktop/main.js');
  const h = m.slice(m.indexOf("ipcMain.handle('wcg:capture'"), m.indexOf('\n});', m.indexOf("ipcMain.handle('wcg:capture'")));
  assert.match(h, /if \(!jtwcCallerOk\(e\) \|\| win\.isMinimized\(\)\) return null;/);
  assert.match(h, /capturePage\(rect\)/);
  assert.match(h, /MAX = 4e6/);
  assert.match(read('desktop/preload.js'), /capture: \(r\) => ipcRenderer\.invoke\('wcg:capture', \{ x: /);
});
