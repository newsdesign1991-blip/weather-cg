// AI 연결 끝까지 점검(12-21) — 앱(점검 모드, 숨김 창)을 띄우고 설정에서 켜고 Codex 설정에 등록한 뒤, 그 설정에 적힌 다리 exe 를
// Codex 처럼 표준 입출력(MCP)으로 부려 본다. 사용자 앱·사용자 Codex 설정(~/.codex)은 건드리지 않는다(임시 사용자 폴더·임시 CODEX_HOME).
// 사용: node desktop/test/llm-flow-check.cjs [--net] [--typhoon] [--min] [--shots=<폴더>] [--hold=<초>] [--exe=<구운 앱 exe>]
//  - --exe: 개발판 대신 구운 앱(win-unpacked\날씨 CG.exe)을 점검 모드로 — 설치판에서 AI 연결 확인(12-24)
//  - 기본: 인터넷 없이 되는 것(켜기·등록·시작 화면·칠하기·글자·라벨·되돌리기·화면·저장·끄기) — 약 1분
//  - --typhoon: 기상청 태풍만(힌남노 기간·라벨·지명·비교 — --net 과 따로 돌릴 수 있게)
//  - --net: 기상청에서 진짜로 특보·통보문·기온·미세먼지를 받아 칠한다(이 점검용 헬퍼를 빈 포트에 따로 띄운다)
//  - --min: 창을 보였다가 작업 표시줄로 내려 둔 채 부린다(사용자가 Codex 를 보며 앱을 내려 둔 때)
//  - --shots: view_screen 그림을 그 폴더에 남긴다    - --hold=<초>: 끝난 뒤 앱을 그만큼 켜 둔다(진짜 Codex 로 불러 볼 때 — 등록 정보 위치를 출력)
// 출력: JSON { ok, fails[], steps[] }. 하나라도 어긋나면 종료코드 1.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { rmTestProfile } = require('./test-profile.cjs');
const { tomlCommand } = require('../llm-link');

const DESK = path.resolve(__dirname, '..'), ROOT = path.resolve(DESK, '..');
const ELECTRON = path.join(DESK, 'node_modules', 'electron', 'dist', 'electron.exe');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const TYP = args.includes('--typhoon'), NET = args.includes('--net'), LIVE = NET || TYP, MIN = args.includes('--min'), SHOTS = opt('shots', ''), HOLD = +opt('hold', 0) || 0, EXE = opt('exe', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const fails = [], steps = [];
const ok = (name, cond, more) => { steps.push({ name, ok: !!cond, ...(more !== undefined ? { more } : {}) }); if (!cond) fails.push(name + (more !== undefined ? ' — ' + JSON.stringify(more).slice(0, 500) : '')); };

let app = null, wns = null, home = '';
const kill = () => {
  if (app) { try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {} rmTestProfile(app.pid); app = null; }
  if (wns) { try { wns.close(); } catch (e) {} wns = null; }
  if (home) { fs.rmSync(home, { recursive: true, force: true }); home = ''; }
};

// 다리 exe 하나 = MCP 클라이언트 하나
function mcp(exe) {
  const p = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let buf = '', id = 0; const wait = new Map(), other = [];
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch (e) { other.push(line.slice(0, 200)); continue; }
      const f = wait.get(m.id); if (f) { wait.delete(m.id); f(m); } else other.push(m);
    }
  });
  const req = (method, params) => new Promise((res, rej) => {
    const n = ++id; wait.set(n, res);
    setTimeout(() => { if (wait.delete(n)) rej(new Error(method + ' 답 없음')); }, 180000).unref();
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, ...(params ? { params } : {}) }) + '\n');
  });
  const call = async (name, a) => {
    const t0 = Date.now(), m = await req('tools/call', { name, arguments: a || {} }), r = m.result || {};
    const t = ((r.content || []).find((c) => c.type === 'text') || {}).text || '', img = (r.content || []).find((c) => c.type === 'image');
    let j = null; try { j = JSON.parse(t); } catch (e) { /* 글 */ }
    return { err: r.isError === true, text: t, j, img: img ? Buffer.from(img.data, 'base64') : null, ms: Date.now() - t0 };
  };
  return { p, req, call, other, note: (method) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n') };
}

(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'wcg-llm-check-'));
  const codex = path.join(home, 'codex'); fs.mkdirSync(codex);
  const before = 'model = "x"\r\n\r\n# 남의 묶음\r\n[mcp_servers.other]\r\ncommand = \'C:\\a.exe\'\r\n\r\n[projects."d:\\\\x"]\r\ntrust_level = "trusted"\r\n';
  fs.writeFileSync(path.join(codex, 'config.toml'), before);
  const port = await freePort();
  const env0 = { ...process.env }; if (EXE) for (const k of ['WCG_APP_DIR', 'ELECTRON_RUN_AS_NODE']) delete env0[k];   // 구운 앱은 자기 안의 웹앱 그대로
  app = spawn(EXE || ELECTRON, [...(EXE ? [] : ['.']), `--remote-debugging-port=${port}`], {
    cwd: EXE ? path.dirname(EXE) : DESK, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    env: { ...env0, ...(EXE ? {} : { WCG_APP_DIR: ROOT }), WCG_TEST: '1', WCG_TEST_SIZE: '1600x900', WCG_TEST_CODEX_HOME: codex, ...(MIN ? { WCG_TEST_SHOW: '1' } : {}), ...(LIVE ? { WCG_TEST_DATA_FETCH: '1', WCG_TEST_DATA_KEY: '1' } : {}) },
  });
  let mainLog = ''; app.stdout.on('data', (d) => { mainLog += d; }); app.stderr.on('data', (d) => { mainLog += d; });
  let page = null;
  for (let i = 0; i < 60 && !page; i++) { await sleep(300); try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((p) => p.type === 'page' && p.url.startsWith('app://weathercg')); } catch (e) {} }
  if (!page) throw new Error('앱 페이지를 못 찾음 ' + mainLog.slice(-800));
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let n = 0; const pend = new Map(), errors = [];
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text); });
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++n; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await cdp('Runtime.enable');
  const ev = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || 'eval'); return r.result.result.value; };
  for (let i = 0; i < 60 && !(await ev('typeof llmWire === "function" && document.readyState === "complete" && typeof work !== "undefined"').catch(() => false)); i++) await sleep(250);
  await sleep(1200);
  // 숨김 창이 프레임을 계속 그리게(그림 굽기가 멈추지 않게)
  if (MIN) {   // 진짜로 내려 둔다 — 이때는 프레임을 깨워 주지 않는다(평소와 같게)
    const ps = `Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);'; $h=(Get-Process -Id ${app.pid}).MainWindowHandle; [void][N.W]::ShowWindow($h, 6); Start-Sleep -Milliseconds 800; [N.W]::IsIconic($h)`;
    let r = ''; try { r = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim(); } catch (e) { r = String(e.message).slice(0, 200); }
    ok('창을 내려 둠', r === 'True', r);
  }
  const keep = setInterval(() => { if (MIN) return; try { ws.send(JSON.stringify({ id: ++n, method: 'Page.captureScreenshot', params: { format: 'jpeg', quality: 5, clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 } } })); } catch (e) {} }, 1500); keep.unref();

  // ---- 처음 = 꺼짐, 켜기·등록 ----
  let s = await ev('wcgDesktop.llmState()');
  ok('기본 꺼짐', s && s.on === false && s.open === false && s.registered === false && s.codex === true, s);
  ok('설정 메뉴 묶음이 보임', await ev('!document.querySelector("#cfgLlmGroup").hidden && !!document.querySelector("#llmOn") && !document.querySelector("#llmOn").checked'));
  await ev('(() => { const c = document.querySelector("#llmOn"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); })()'); await sleep(500);
  s = await ev('wcgDesktop.llmState()'); ok('스위치로 켜짐', s.on && s.open, s);
  await ev('document.querySelector("[data-llm-act=on]").click()'); await sleep(1500);
  s = await ev('wcgDesktop.llmState()'); ok('Codex 등록', s.registered, { s, log: mainLog.split('\n').filter((l) => /\[llm\]/.test(l)) });
  const cfg = fs.readFileSync(path.join(codex, 'config.toml'), 'utf8'), exe = tomlCommand(cfg);
  ok('다른 설정은 그대로', cfg.startsWith(before.trimEnd()) && cfg.includes('[mcp_servers.weathercg]'), cfg);
  ok('고치기 전 사본', fs.readFileSync(path.join(codex, 'config.toml.weathercg-bak'), 'utf8') === before);
  ok('메뉴에 연결됨', /연결돼 있어요/.test(await ev('document.querySelector("#llmBox").textContent')));

  // ---- 'Codex로 시작'(장면 설정 창의 띠) — 시험이라 주소만 적힌다. 첫 지도를 그리면 안내 창과 장면 설정 창이 저절로 닫힌다 ----
  await ev('(() => { const x = document.querySelector("#tossOv .tossX"); if (x) x.click(); if (!cgSetupIsOpen()) openCgSetup(); _llm.fresh = false; document.querySelector("#cgsCodex").click(); })()'); await sleep(700);
  ok('Codex로 시작 — 새 대화 열기', /열기\(시험\) codex:\/\/new\?prompt=/.test(mainLog) && /새 대화를 열었어요/.test(await ev('document.querySelector("#tossOv .llmSteps").textContent')), mainLog.split('\n').filter((l) => /\[llm\]/.test(l)));

  // ---- MCP ----
  const c = mcp(exe);
  const init = await c.req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } });
  ok('initialize', init.result && init.result.serverInfo.name === 'weathercg' && init.result.protocolVersion === '2025-06-18' && /get_status/.test(init.result.instructions), init);
  c.note('notifications/initialized');
  const tools = (await c.req('tools/list')).result.tools; ok('tools/list', tools.length === 26 && tools.every((t) => t.inputSchema && t.annotations), tools.length);
  ok('모르는 요청은 오류', (await c.req('resources/list')).error.code === -32601);

  let r = await c.call('get_status'); ok('시작 화면 상태', !r.err && r.j.screen === '시작 화면' && r.j.previous_work === false, r.text);
  r = await c.call('paint_regions', { items: [{ regions: ['서울'], color: '빨강' }] }); ok('시작 화면에서 칠하기는 거절', r.err && /set_scene/.test(r.text), r.text);
  r = await c.call('set_scene', { map: 'sgg' }); ok('시작엔 둘 다 있어야', r.err && /cg 와 map/.test(r.text), r.text);
  r = await c.call('set_scene', { map: 'sgg', cg: 'normal' }); ok('장면 시작', !r.err && r.j.map === 'sgg' && r.j.cg === '노말 CG', r.text.slice(0, 300));
  await sleep(500); const left = () => ev('JSON.stringify([document.querySelector("#tossOv") && document.querySelector("#tossOv").className + " | " + document.querySelector("#tossOv .tossTitle").textContent, cgSetupIsOpen()])'); let l0 = await left(); for (let i = 0; i < 25 && l0 !== '[null,false]'; i++) { await sleep(100); l0 = await left(); } ok('안내 창·장면 설정 창이 저절로 닫힘', l0 === '[null,false]', l0);   // 닫히는 움직임(.34초)이 늦을 수 있어 3초까지 기다린다

  const u0 = await ev('undoStack.length');
  r = await c.call('paint_regions', { items: [{ regions: ['강원', '경상남도', '경기 광주시'], color: '#FA2E1E' }, { regions: ['고성', '없는곳', '광주'], color: '하늘색' }] });
  ok('지역 칠하기 — 시도·이름·모호·없음', !r.err && r.j.done.length === 4 && r.j.not_painted.length === 2 && r.j.not_painted[0].candidates.length === 2, r.text);
  ok('칠이 지도에', await ev('fills()["강원/고성군"] === "#FA2E1E" && fills()["경기/광주시"] === "#FA2E1E" && fills()["광주/광주"] === "#5BC5F2" && zoneEls.get("강원/고성군")[0].el.getAttribute("fill") === "#FA2E1E"'));
  ok('되돌리기 한 칸', (await ev('undoStack.length')) === u0 + 1);
  r = await c.call('set_texts', { date: '내일', title: '시험 제목', unit: '' }); ok('글자 바꾸기', !r.err && r.j.changed === 3 && r.j.texts.some((t) => t.text === '시험 제목'), r.text);
  ok('화면 글자', /시험 제목/.test(await ev('document.querySelector("#L_title").textContent')));
  r = await c.call('set_texts', { title: '두 번째 제목', unit: '단위 : mm' }); ok('고친 제목도 다시 찾음', !r.err && r.j.texts.some((t) => t.text === '두 번째 제목') && r.j.texts.some((t) => t.text === '단위 : mm'), r.text);
  r = await c.call('undo'); ok('undo — 글자', !r.err && r.j.texts.some((t) => t.text === '시험 제목'), r.text);
  r = await c.call('undo', { steps: 2 }); ok('undo 2 — 칠', !r.err && (await ev('Object.keys(fills()).length')) === 0, r.text);
  r = await c.call('redo'); ok('redo', !r.err && (await ev('fills()["강원/고성군"]')) === '#FA2E1E', r.text);
  r = await c.call('find_regions', { query: '강릉' }); ok('지역 찾기', !r.err && r.j.matches.some((m) => m.id === '강원/강릉시'), r.text);
  r = await c.call('paint_regions', { items: [{ regions: ['한라산'], color: '흰색' }] }); ok('산 표시', !r.err && /한라산/.test(r.j.done[0].painted), r.text);
  r = await c.call('paint_regions', { items: [{ regions: ['서울'], color: '무지개' }] }); ok('모르는 색은 안 칠함', r.err && /색을 알 수 없어요/.test(r.text), r.text);
  r = await c.call('view_screen', { width: 960 }); ok('화면 그림', !r.err && r.img && r.img.readUInt32BE(16) === 960 && r.img.length > 20000, r.img && r.img.length);
  if (SHOTS && r.img) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'paint.png'), r.img); }
  r = await c.call('save_image', { name: '시험/..\\저장:이름' }); const p1 = r.j && r.j.saved;
  ok('이미지 저장 — 폴더 밖으로 안 나감', !r.err && fs.existsSync(p1) && path.basename(path.dirname(p1)) === 'llm-images' && fs.readFileSync(p1).readUInt32BE(16) === 1920, r.text);
  r = await c.call('save_image', { name: '시험/..\\저장:이름', layer: 'fills' }); ok('같은 이름은 새 이름으로', !r.err && r.j.saved !== p1 && / \(2\)\.png$/.test(r.j.saved), r.text);
  r = await c.call('set_scene', { map: 'warnsea' }); r = await c.call('paint_regions', { items: [{ regions: ['강릉', '동해중부앞바다', '경상북도', '강원중부앞바다'], color: '폭염경보' }] });
  ok('특보 지도 — 구역 묶음·시도·바다', !r.err && !r.j.not_painted && r.j.done.map((x) => x.count).join() === '2,3,' + r.j.done[2].count + ',1' && r.j.done[2].count > 25 && r.j.done[0].color === '#FA2E1E', r.text);
  // 칠한 지역 이름 라벨(12-22) — 서울 구 11곳(사용자 CG '저상형 청소차 현황'), 동만 칠한 때, 전국 시도·시군
  const look = async (nm) => { if (!SHOTS) return; const v = await c.call('view_screen', { width: 1280 }); fs.mkdirSync(SHOTS, { recursive: true }); if (v.img) fs.writeFileSync(path.join(SHOTS, nm + '.png'), v.img); };
  // 라벨끼리·제목과 겹침, 화면 밖 — 없어야 한다
  const clash = () => ev(`(() => { const L = S.labels.filter((b) => !b.off).map((b) => [b.title || b.txt, itemRect('label', b.id)]), T = S.texts.filter((t) => !t.off && t.txt.trim()).map((t) => ['글 ' + t.txt, itemRect('text', t.id)]), out = [], hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    L.forEach(([n, r], i) => { if (r.x0 < 0 || r.y0 < 0 || r.x1 > 1920 || r.y1 > 1080) out.push(n + ' 화면 밖'); L.slice(i + 1).concat(T).forEach(([m, q]) => { if (hit(r, q)) out.push(n + '×' + m); }); }); return out; })()`);
  r = await c.call('set_scene', { map: 'seoul' }); r = await c.call('label_regions'); ok('칠한 곳이 없으면 라벨 안 닮', r.err && /paint_regions/.test(r.text), r.text);
  await c.call('set_texts', { texts: [{ id: 't1', text: '서울시' }, { id: 't2', text: '저상형 청소차 현황' }, { id: 't3', text: '자료 : 서울시' }] });
  r = await c.call('paint_regions', { items: [{ regions: ['은평구'], color: '#A9EFB0' }, { regions: ['서대문구', '강동구', '양천구', '영등포구', '구로구', '관악구'], color: '#6BE07A' }, { regions: ['용산구'], color: '#12A62B' }, { regions: ['마포구', '금천구'], color: '#0B7220' }, { regions: ['강남구'], color: '#064515' }] });
  ok('서울 구 칠하기', !r.err && r.j.done.length === 11 && !r.j.not_painted, r.text);
  const u2 = await ev('undoStack.length'); r = await c.call('label_regions'); await look('seoul-gu');
  ok('구 라벨 11개 — 이름·칠한 색·글자색', !r.err && r.j.added.map((x) => x.text).sort().join() === '강남구,강동구,관악구,구로구,금천구,마포구,서대문구,양천구,영등포구,용산구,은평구' && r.j.added.find((x) => x.text === '강남구').color === '#064515' && (await ev('S.labels.map((b) => b.txtCol).sort().join()')) === Array(7).fill('#064515').concat(Array(4).fill('#FFFFFF')).sort().join(), [r.ms, r.text]);
  ok('구 라벨 — 되돌리기 한 칸·겹침 없음', (await ev('undoStack.length')) === u2 + 1 && !(await clash()).length, await clash());
  await c.call('paint_regions', { items: [{ regions: ['은평구'], color: '빨강' }, { regions: ['중구'], color: '노랑' }] }); r = await c.call('label_regions');
  ok('다시 부르면 새로 칠한 곳만 더하고 색만 맞춤', !r.err && r.j.added.map((x) => x.text).join() === '중구' && r.j.already.length === 11 && r.j.already.find((x) => x.text === '은평구').color === '#FA2E1E' && !(await clash()).length, r.text.slice(0, 600));
  r = await c.call('edit_labels', { items: [{ label: '은평구', x: 300, y: 700, text: '3대', title: '은평구' }, { label: '중구', remove: true }] });
  ok('라벨 옮기기·내용·지우기', !r.err && r.j.changed === 1 && r.j.removed === 1 && r.j.labels.some((x) => x.title === '은평구' && x.text === '3대' && x.x === 300 && x.y === 700) && !r.j.labels.some((x) => x.text === '중구'), r.text);
  r = await c.call('edit_labels', { items: [{ label: '없는구', text: 'x' }] }); ok('없는 라벨은 안 바꿈', r.err && /없는 라벨/.test(r.text), r.text.slice(0, 200));
  r = await c.call('undo', { steps: 4 }); ok('라벨 되돌리기', !r.err && (await ev('S.labels.length')) === 0 && (await ev('Object.keys(fills()).length')) > 100, r.text);
  r = await c.call('label_regions', { items: [{ region: '강남구', text: '12대' }, { region: '마포구', text: '9대' }, { region: '종로구' }] }); await look('seoul-num');
  ok('이름 + 숫자 라벨, 안 칠한 곳은 알림', !r.err && r.j.added.length === 2 && r.j.added[0].title === '강남구' && r.j.added[0].text === '12대' && /칠하지 않은/.test(r.j.not_labeled[0].why), r.text);
  await c.call('undo', { steps: 2 }); r = await c.call('paint_regions', { items: [{ regions: ['성수1가1동', '성수2가1동', '한남동', '여의도동'], color: '하늘색' }, { regions: ['역삼1동', '잠실본동', '목1동'], color: '빨강' }] }); const dn = r.j ? r.j.done.length : 0;
  r = await c.call('label_regions'); await look('seoul-dong'); ok('동 라벨 — 지시선', !r.err && dn >= 6 && r.j.added.length === dn && (await ev("S.labels.every((b) => b.style === 'leader' && b.ax > 0)")) && !(await clash()).length, [dn, r.text, await clash()]);
  await c.call('undo', { steps: 2 }); await c.call('set_scene', { map: 'sgg' }); await c.call('paint_regions', { items: [{ regions: ['강원', '전남', '제주'], color: '파랑' }, { regions: ['경기 수원', '부산', '포항', '한라산'], color: '노랑' }] });
  r = await c.call('label_regions'); await look('sgg'); ok('전국 — 시도 전체는 하나, 시군은 이름', !r.err && ['강원', '전남', '부산'].every((n) => r.j.added.some((x) => x.text === n)) && !(await clash()).length, [r.text, await clash()]); await c.call('undo', { steps: 2 });

  // 통보문 색칠 — 언급한 곳에 구멍이 없다(12-25). 화면에서 바로 부른다(인터넷 없이)
  { const T = "* 예상 적설(25~26일)\\n- (충청권) 충남서해안: 3~8cm(많은 곳 충남남부서해안 10cm 이상)/ 세종.충남북부내륙: 1~5cm/ 대전.충남남부내륙, 충북중.남부: 1~3cm\\n- (전라권) 전북서해안.남부내륙, 전남광주서해안: 5~15cm(많은 곳 전라서해안 30cm 이상, 전북남부내륙 20cm 이상)/ 전남광주중부내륙.서부남해안: 3~8cm(많은 곳 10cm 이상)/ (25일) 전북북부내륙, 전남광주동부내륙: 1~5cm/ (25일) 전남광주남동부: 1cm 안팎";
    const b = await ev(`(() => { applyBulletin("${T}"); const F = fills(), lab = (n) => { const s = bulSpecs.find((x) => x.col.toUpperCase() === (F[n] || '').toUpperCase()); return s && s.labelTxt; };
      const o = { blank: curZones().filter((z) => /충남|충북|대전|세종|전남|전북/.test(z.sido) || z.id === '광주/광주').filter((z) => !F[z.id]).map((z) => z.zone).sort().join(), vals: ['광주/광주', '충남/당진시', '충남/공주시', '충북/청주시', '전북/정읍시', '전남/완도군', '전남/여수시', '전남/곡성군'].map(lab).join() }; return o; })()`);
    await look('bulletin-holes'); ok('통보문 색칠 — 빈 곳은 언급 없는 충북 북부뿐, 값도 제자리', b.blank === '단양군,음성군,제천시,충주시' && b.vals === '3~8cm,3~8cm,1~3cm,1~3cm,5~15cm,3~8cm,1cm,1~5cm', b); await c.call('undo'); }

  const many = await Promise.all([c.call('get_status'), c.call('find_regions', {}), c.call('nope'), c.call('get_status')]);
  ok('한꺼번에 불러도 차례로', many[0].j && many[1].j && many[2].err && many[3].j, many.map((x) => x.text.slice(0, 60)));

  // 지도 확대·밝기·범례(12-22)
  { const m0 = await ev('JSON.stringify(S.map)');
    r = await c.call('zoom_map', { regions: ['강원'] }); await look('zoom'); const box = await ev("(() => { const e = curZones().filter((z) => z.sido === '강원').flatMap((z) => zoneEls.get(z.id).filter((v) => !v.inset).map((v) => zoneRectRoot(v.el))); return [Math.min(...e.map((v) => v.x0)), Math.min(...e.map((v) => v.y0)), Math.max(...e.map((v) => v.x1)), Math.max(...e.map((v) => v.y1))]; })()");
    ok('지역에 맞춰 확대 — 화면 안에 크게', !r.err && r.j.centered_on === '강원' && box[0] > 500 && box[1] > 0 && box[2] < 1920 && box[3] < 1080 && box[2] - box[0] > 700, [r.text, box]);
    ok('본토를 가리는 섬 상자는 비켜 둠', await ev('S.insets.ongjin.box[0] < -1000 && S.insets.jeju.box[0] < -1000 && S.insets.ulleung.box[0] > 0')); r = await c.call('zoom_map', { reset: true }); ok('처음 크기로', !r.err && (await ev('S.insets.jeju.box[0] > 0 && S.insets.jeju.homeX == null')) && Math.abs((await ev('S.map.s')) - JSON.parse(m0).s) < 0.02, [r.text, m0]); await c.call('undo', { steps: 2 }); ok('확대 되돌리기', (await ev('JSON.stringify(S.map)')) === m0);
    r = await c.call('zoom_map', { regions: ['제주'] }); ok('상자 안 섬은 안내', r.err && /warnsea/.test(r.text), r.text); r = await c.call('zoom_map', {}); ok('확대 — 인자 없으면 안내', r.err, r.text);
    r = await c.call('set_look', { mode: 'light', legend: true, legend_layout: 'horizontal' }); await look('light'); ok('밝은 모드·범례', !r.err && (await ev('!!S.cgLight && !!S.legend.on && !!S.legend.horiz')), r.text); await c.call('undo'); ok('밝기 되돌리기 한 칸', !(await ev('!!S.cgLight')));
    r = await c.call('label_values'); ok('칠한 예보가 없으면 숫자 라벨 안 닮', r.err && /paint_forecast/.test(r.text), r.text); r = await c.call('edit_typhoon', { labels: 'day' }); ok('태풍 지도 아니면 안내', r.err && /load_typhoon/.test(r.text), r.text);
    r = await c.call('filter_warnings', { only: ['한파'] }); ok('특보 지도 아니면 안내', r.err && /load_warnings/.test(r.text), r.text); }

  if (LIVE) {
    const { createWnsServer } = require('../wns/server');
    wns = createWnsServer({ ffmpegPath: 'ffmpeg', framesDir: path.join(home, 'frames'), fontsDirs: [], helperVer: 9999, aeDryRun: true, log: () => {} });
    const hp = await wns.listen(0, '127.0.0.1');
    await ev(`(() => { const f = window.fetch.bind(window), h = WNS_HELPER; window.fetch = (u, o) => f(typeof u === 'string' && u.startsWith(h) ? 'http://127.0.0.1:${hp}' + u.slice(h.length) : u, o); return h; })()`);
    const shot = async (nm) => { if (!SHOTS) return; const v = await c.call('view_screen', { width: 1280 }); fs.mkdirSync(SHOTS, { recursive: true }); if (v.img) fs.writeFileSync(path.join(SHOTS, nm + '.png'), v.img); };
    const u = async () => ev('undoStack.length');
    // 태풍 화면 — 라벨끼리·제목·지명과 겹침, 화면 밖이 없어야 한다
    const tclash = () => ev(`(() => { const R = [...document.querySelectorAll('#L_typhoonLabels g.drag')].map((g) => [g.textContent, zoneRectRoot(g)]), T = S.texts.filter((t) => !t.off && t.txt.trim()).map((t) => ['글 ' + t.txt, itemRect('text', t.id)]), out = [], hit = (a, b) => a.x0 + 2 < b.x1 && b.x0 + 2 < a.x1 && a.y0 + 2 < b.y1 && b.y0 + 2 < a.y1;
      R.forEach(([n, r], i) => { if (r.x0 < 0 || r.y0 < 0 || r.x1 > 1920 || r.y1 > 1080) out.push(n + ' 화면 밖'); R.slice(i + 1).concat(T).forEach(([m, q]) => { if (hit(r, q)) out.push(n + '×' + m); }); }); return out; })()`);
    if (TYP) {
      r = await c.call('find_typhoons', { year: 2022, month: 9 }); ok('태풍 찾기 — 2022년 9월', !r.err && r.j.typhoons.some((t) => t.name === '힌남노' && t.number === 11), [r.ms, r.text.slice(0, 700)]);
      r = await c.call('find_typhoons'); ok('지금 활동 중인 태풍', !r.err && Array.isArray(r.j.active), [r.ms, r.text.slice(0, 400)]);
      let n0 = await u(); r = await c.call('load_typhoon', { typhoons: [{ name: '힌남노' }], from: '2022-09-03', to: '2022-09-06' }); await shot('typhoon-range');
      ok('힌남노 9월 3일~6일', !r.err && /^2022-09-03 \d\d:00 ~ 2022-09-06/.test(r.j.typhoon.showing) && r.j.labels.length === 4 && !(await tclash()).length, [r.ms, r.text.slice(0, 900), await tclash()]); ok('태풍 — 되돌리기 한 칸', (await u()) === n0 + 1, [n0, await u()]);
      r = await c.call('set_texts', { texts: [{ id: 't1', text: '태풍 힌남노' }, { id: 't2', text: '이동 경로' }, { id: 't3', text: '9월 3일~6일' }] }); ok('숨겨 둔 제목이 보임', !r.err && /힌남노.*이동 경로/.test(await ev('document.querySelector("#L_title").textContent')) && !(await tclash()).length, [r.text.slice(0, 300), await tclash()]);
      r = await c.call('edit_typhoon', { places: [{ name: '제주' }, { name: '부산' }], set_labels: [{ at: '2022-09-06 05:00', text: '6일 새벽 상륙' }], wind: { strong: false } }); await shot('typhoon-places');
      ok('지명·콕 집은 라벨·반경 끄기', !r.err && r.j.typhoon.places.join() === '제주,부산' && (await ev(`(() => { const I = [...document.querySelectorAll('#L_typhoon title')].map((t) => zoneRectRoot(t.parentNode)); return [...document.querySelectorAll('#L_typhoonLabels [data-place-label]')].every((g) => { const a = zoneRectRoot(g); return I.length && I.every((b) => a.x0 >= b.x1 || b.x0 >= a.x1 || a.y0 >= b.y1 || b.y0 >= a.y1); }); })()`)) && r.j.labels.some((l) => l.text === '6일 새벽 상륙') && (await ev('S.typhoon.bands.r15.off')) === 1 && !(await tclash()).length, [r.ms, r.text.slice(0, 700), await tclash()]);
      r = await c.call('edit_labels', { items: [{ label: '6일 새벽 상륙', x: 1500, y: 420, color: '빨강' }] }); ok('태풍 라벨 옮기기', !r.err && r.j.labels.some((l) => l.x === 1500 && l.color === '#FA2E1E'), r.text.slice(0, 400));
      r = await c.call('edit_typhoon', { from: '2022-09-05', to: '2022-09-06', labels: '6h' }); await shot('typhoon-6h'); ok('기간 바꾸기·6시간 라벨', !r.err && /^2022-09-05/.test(r.j.typhoon.showing) && r.j.labels.length >= 5 && !(await tclash()).length, [r.ms, r.text.slice(0, 900), await tclash()]);
      r = await c.call('edit_typhoon', { whole: true, labels: 'day' }); await shot('typhoon-whole'); ok('전체 경로', !r.err && r.j.typhoon.showing === '전체' && !(await tclash()).length, [r.ms, r.text.slice(0, 500), await tclash()]);
      r = await c.call('edit_typhoon', { from: '2022-10-01', to: '2022-10-03' }); ok('자료 없는 기간은 안 바꿈', r.err && /자료 기간/.test(r.text) && !(await ev('!!S.typhoon.rangeOn')), r.text);
      r = await c.call('load_typhoon', { typhoons: [{ name: '힌남노', year: 2022 }], issued_at: '2022-09-04 10:00' }); await shot('typhoon-issued'); ok('그때 발표한 예상경로', !r.err && /예상/.test(r.j.typhoon.source) && r.j.issued_at === '2022-09-04 10:00' && r.j.typhoon.last_real <= r.j.issued_at && !(await tclash()).length, [r.ms, r.text.slice(0, 900), await tclash()]);
      r = await c.call('load_typhoon', { from: '2003-09-10', to: '2003-09-13' }); ok('날짜만 — 하나면 그것, 여럿이면 되물음', r.err ? /typhoons 로/.test(r.text) : r.j.typhoon.name, [r.ms, r.text.slice(0, 500)]);
      n0 = await u(); r = await c.call('load_typhoon', { typhoons: [{ name: '힌남노', year: 2022 }, { name: '매미', year: 2003 }], compare: true }); await shot('typhoon-compare'); ok('태풍 비교 — 둘 겹치기', !r.err && r.j.typhoon.lines.length === 2 && !(await tclash()).length, [r.ms, r.text.slice(0, 900), await tclash()]); ok('비교 — 되돌리기 한 칸', (await u()) === n0 + 1);
      r = await c.call('edit_typhoon', { lines: [{ name: '매미', color: '노랑', label: '매미(2003)' }], labels: 'ends' }); await shot('typhoon-compare2'); ok('비교 선 이름·색', !r.err && !(await tclash()).length && r.j.typhoon.lines.some((l) => l.name === '매미(2003)' && l.color === '#FFCE00'), [r.ms, r.text.slice(0, 500)]);
      r = await c.call('edit_typhoon', { places: ['도쿄', '서울', '베이징', '상하이'].map((name) => ({ name })) }); await shot('typhoon-compare-places');   // 12-25: 비교 지도에서도 지명이 그려진다(앞에서 넣은 제주·부산도 이어진다)
      { const pl = await ev(`(() => { const R = [...document.querySelectorAll('#L_typhoonLabels > g')].map((g) => [g.textContent, zoneRectRoot(g)]), hit = (a, b) => a.x0 + 2 < b.x1 && b.x0 + 2 < a.x1 && a.y0 + 2 < b.y1 && b.y0 + 2 < a.y1, clash = []; R.forEach((a, i) => R.slice(i + 1).forEach((b) => { if (hit(a[1], b[1])) clash.push(a[0] + ' / ' + b[0]); }));
        return { names: [...document.querySelectorAll('#L_typhoonLabels [data-place-label]')].map((g) => g.textContent).join(), dots: document.querySelectorAll('#L_typhoon [data-place-dot]').length, clash, menu: getComputedStyle(document.querySelector('.sec[data-sec="typhoonPlaces"]')).display !== 'none', rows: document.querySelectorAll('#placeList .row').length, sub: S.typhoon.places.filter((p) => p.sub).length, lines: document.querySelectorAll('#L_typhoonLabels [data-place-leader]').length }; })()`);
        ok('비교 지도 지명 — 점·이름표가 보이고 안 겹침, 사이드바에도', !r.err && pl.names === '제주,부산,도쿄,서울,베이징,상하이' && pl.dots === 6 && !pl.clash.length && pl.menu && pl.rows === 6 && pl.sub === 6 && pl.lines === 0, [r.ms, r.text.slice(0, 500), pl]);
        const st = () => ev("JSON.stringify([S.typhoon.places.filter((p) => !p.sub).map((p) => p.name), document.querySelectorAll('#L_typhoonLabels [data-place-leader]').length])");
        r = await c.call('edit_typhoon', { places: [{ name: '도쿄', small: false }] }); await shot('typhoon-compare-callout'); const a = await st(); r = await c.call('edit_typhoon', { places: [{ name: '도쿄', small: true }] }); ok('지명 모양 — 기본은 부지명, 말풍선으로 바꿨다가 되돌리기', !r.err && a === '[["도쿄"],1]' && (await st()) === '[[],0]', [a, await st()]); }
      r = await c.call('load_typhoon', { typhoons: [{ name: '없는태풍', year: 2022 }] }); ok('없는 태풍 — 그해 목록을 알려 줌', r.err && /힌남노/.test(r.text), [r.ms, r.text.slice(0, 300)]);
      r = await c.call('load_typhoon', { sources: ['jma'] }); ok('일본 기상청 — 있으면 그리고 없으면 안내', !r.err || /일본 기상청/.test(r.text), [r.ms, r.text.slice(0, 300)]); r = await c.call('load_typhoon', {}); ok('지금 태풍 — 있으면 그리고 없으면 안내', !r.err || /활동 중/.test(r.text), [r.ms, r.text.slice(0, 300)]);
      r = await c.call('zoom_map', { regions: ['제주', '부산'] }); await shot('typhoon-zoom'); ok('태풍 지도 확대', !r.err, r.text.slice(0, 200)); await c.call('set_scene', { map: 'sgg' });
    }
    if (NET) {
    r = await c.call('load_warnings', { sea: false }); ok('특보 불러와 칠하기', !r.err && r.j.result, [r.ms, r.text.slice(0, 700)]); await shot('warnings');
    { const d = new Date(Date.now() + 9 * 3600e3 + 6 * 3600e3).toISOString(); r = await c.call('load_warnings', { at: d.slice(0, 10) + ' ' + d.slice(11, 13) + ':00', sea: true }); ok('앞으로의 시각 특보(여섯 시간 뒤)', !r.err && /발효 예정/.test(r.j.note), [r.ms, r.text.slice(0, 500)]); await shot('warnings-later');
      const off = r.err ? [] : r.j.warnings.flatMap((w) => w.not_on_map || []); ok('지도에 자리가 없는 육지 특보구역 없음', !off.some((n) => !/바다$/.test(n)), off);
      r = await c.call('load_warnings', { at: '2035-01-01 09:00' }); ok('사흘 뒤를 넘으면 안내', r.err && /사흘/.test(r.text), r.text); }
    r = await c.call('load_warnings', { at: '2026-08-05 14:00', sea: false }); ok('지난 시각 특보', !r.err && r.j.warnings.length, [r.ms, r.text.slice(0, 500)]); await shot('warnings-past');
    { const nm = r.j.warnings.map((w) => w.name), one = nm[0]; r = await c.call('filter_warnings', { only: [one] }); await shot('warnings-only'); ok('한 종류만 보기', !r.err && r.j.warnings.filter((w) => w.shown).map((w) => w.name).join() === one, [nm, r.text.slice(0, 300)]); r = await c.call('filter_warnings', { only: ['없는특보'] }); ok('없는 특보 이름은 안내', r.err && /지금/.test(r.text), r.text.slice(0, 200)); await c.call('undo'); }
    const b = await c.call('load_bulletin'); ok('통보문 목록', !b.err, [b.ms, b.text.slice(0, 700)]);
    if (b.j && b.j.choices && b.j.choices.length) { const u1 = await u(); r = await c.call('paint_bulletin', { pick: 0 }); ok('통보문 칠하기 · 숫자 라벨 · 되돌리기 한 칸', !r.err && (await u()) === u1 + 1 && (await ev('S.labels.some((b) => b.bul)')), [r.ms, r.text.slice(0, 500)]); await shot('bulletin'); }
    r = await c.call('load_forecast', { kind: 'tm' }); ok('기온 목록', !r.err && r.j.choices.length, [r.ms, r.text.slice(0, 500)]);
    r = await c.call('paint_forecast', { kind: 'tm', pick: 0 }); ok('기온 칠하기', !r.err, [r.ms, r.text.slice(0, 500)]); ok('앞서 본 특보 범례가 안 남음', !/폭염|열대야|풍랑/.test(await ev('document.querySelector("#L_legend").textContent'))); await shot('temp');
    r = await c.call('label_regions', { items: ['서울', '강릉', '대전', '광주', '대구', '부산'].map((region) => ({ region })) }); ok('기온 지도에 이름 라벨', !r.err && r.j.added.length === 6, r.text.slice(0, 500)); await shot('temp-labels'); await c.call('undo');
    { const n0 = await u(); r = await c.call('label_values'); await shot('temp-values'); ok('기온 — 주요 도시 숫자', !r.err && r.j.added.length === 12 && r.j.added.every((l) => /^-?\d+℃$/.test(l.text)) && !(await clash()).length && (await u()) === n0 + 1, [r.ms, r.text.slice(0, 700), await clash()]);
      r = await c.call('label_values', { regions: ['서울', '철원', '대관령', '부산', '고성'] }); ok('기온 — 고른 도시만, 모르는 곳은 알림', !r.err && r.j.added.map((l) => l.title).join() === '서울,철원,부산' && r.j.not_labeled.length === 2 && (await ev('S.labels.length')) === 3, r.text.slice(0, 600));
      await c.call('set_scene', { map: 'seoul' }); const away = await ev('S.labels.length'); await c.call('set_scene', { map: 'sgg' }); ok('숫자 라벨은 자기 지도에만', away === 0 && (await ev('S.labels.length')) === 3, away); }
    r = await c.call('paint_forecast', { kind: 'pty', pick: 0 }); ok('다른 항목은 목록 먼저', r.err && /load_forecast/.test(r.text), r.text);
    r = await c.call('load_forecast', { kind: 'pty' }); ok('비·눈 목록(다시 안 받음)', !r.err && r.ms < 3000, [r.ms, r.text.slice(0, 300)]);
    r = await c.call('paint_forecast', { kind: 'pty', pick: 1 }); ok('비·눈 칠하기', !r.err, [r.ms, r.text.slice(0, 500)]); ok('다른 예보를 칠하면 앞 숫자는 사라짐', (await ev("S.labels.filter((b) => b.bul === 'val').length")) === 0);
    r = await c.call('load_forecast', { kind: 'wsd' }); r = await c.call('paint_forecast', { kind: 'wsd', pick: 0 }); r = await c.call('label_values'); await shot('wind-values'); ok('바람 숫자', !r.err && r.j.added.every((l) => /m\/s$/.test(l.text)), r.text.slice(0, 400));
    { await c.call('set_look', { legend: true }); const g0 = await ev('document.querySelector("#L_legend").textContent'); await c.call('load_forecast', { kind: 'tm' }); await c.call('paint_forecast', { kind: 'tm', pick: 1 }); { const words = () => ev('S.texts.filter((t) => !t.off).map((t) => t.txt).join("|")'), w0 = await words(), m1 = await ev('JSON.stringify(S.map)'); await c.call('set_look', { mode: 'light' }); const w1 = await words(); ok('밝은 모드 — 제목 글자·지도 크기는 그대로', /기온/.test(w0) && w1 === w0 && (await ev('JSON.stringify(S.map)')) === m1 && (await ev('!!S.cgLight')), [w0, w1]); await shot('light-temp'); await c.call('undo');
        await c.call('set_scene', { cg: 'vf' }); const w2 = await words(); ok('CG 종류만 바꿔도 제목 글자는 그대로', /기온/.test(w2) && /℃/.test(w2) && !/강수|mm/.test(w2), w2); ok('VF — 긴 제목과 단위가 안 겹침', await ev("(() => { const a = itemRect('text', 't1'), b = itemRect('text', 't3'); return b.x0 >= a.x1; })()")); await shot('vf-temp'); await c.call('undo'); ok('CG 종류 되돌리기 — 제목도', (await words()) === w0, await words()); }
      {   // 앱의 [밝은 모드] 단추를 손으로 눌러도 제목은 그대로(12-22 사용자)
        const st = () => ev('JSON.stringify([S.texts.filter((t) => !t.off).map((t) => t.txt), S.cgLight ? 1 : 0, [...document.querySelectorAll("#L_title text")].map((t) => t.textContent)])').then(JSON.parse), press = (m) => ev('document.querySelector(\'#cgMode button[data-cg="' + m + '"]\').click()');
        await c.call('set_texts', { title: '내일 낮 기온' }); const n0 = await ev('undoStack.length'), b0 = await st();
        await press('light'); const b1 = await st(); ok('단추로 밝은 모드 — 제목 그대로(화면 글자도)', b1[1] === 1 && String(b1[0]) === String(b0[0]) && String(b1[2]) === String(b0[2]) && b0[0].includes('내일 낮 기온'), [b0, b1]); await shot('btn-light');
        ok('밝은 모드 제목은 남색', await ev('S.texts.filter((t) => !t.off).every((t) => String(t.col).toUpperCase() !== "#FFFFFF")'), await ev('JSON.stringify(S.texts.map((t) => t.col))'));
        await press('dark'); const b2 = await st(); ok('단추로 다시 어두운 모드 — 제목 그대로', b2[1] === 0 && String(b2[0]) === String(b0[0]), b2); ok('단추 두 번 = 되돌리기 두 칸', (await ev('undoStack.length')) === n0 + 2, [n0, await ev('undoStack.length')]);
        await c.call('undo', { steps: 2 }); ok('되돌려도 제목 그대로', String((await st())[0]) === String(b0[0]), await st());
        await c.call('set_scene', { cg: 'vf' }); await press('light'); const v = await st(); ok('VF 에서 단추로 밝은 모드 — 제목 그대로, 단위와 안 겹침', v[1] === 1 && /내일 낮 기온/.test(String(v[0])) && (await ev("(() => { const a = itemRect('text', 't1'), b = itemRect('text', 't3'); return !b || b.x0 >= a.x1; })()")), v); await shot('btn-vf-light'); await c.call('undo', { steps: 2 }); await c.call('undo');
      }
      {   // 앱의 장면 설정 창에서 CG 종류만 바꿔도 제목은 그대로(12-24 사용자)
        const st = () => ev('JSON.stringify([...document.querySelectorAll("#L_title text")].map((t) => t.textContent))').then(JSON.parse), box = (i) => ev('JSON.stringify(itemRect("text", "' + i + '"))').then(JSON.parse);
        const kind = async (r) => { await ev('openCgSetup()'); await ev('document.querySelector(\'#resBtns button[data-res="' + r + '"]\').click()'); await ev('document.querySelector("#cgsDone").click()'); await new Promise((d) => setTimeout(d, 450)); return st(); };
        await c.call('load_forecast', { kind: 'tm' }); await c.call('paint_forecast', { kind: 'tm', pick: 1 }); await ev('document.querySelector("#addText").click()'); await ev('(() => { const t = S.texts[S.texts.length - 1]; t.txt = "자료 : 기상청"; t.x = 1500; t.y = 1030; renderTexts(); })()');
        const k0 = await st(), n0 = await ev('undoStack.length'); ok('시작 — 기온 제목 + 더한 줄', k0.length === 4 && /기온/.test(k0[1]), k0);
        const kv = await kind('1920x1080-vf'); ok('장면 설정 → VF: 한 줄로 이은 지금 제목', kv[0] === k0[0] + ' ' + k0[1] && kv[1] === '℃' && kv[2] === '자료 : 기상청', kv);
        ok('CG 종류 한 번 = 되돌리기 한 칸', (await ev('undoStack.length')) === n0 + 1);
        const inBar = async () => { const a = await box('t1'), b = await box('t3'), x = await ev('S.texts.find((t) => t.id[0] === "x").id').then(box), e = await ev('S.vfBar.x + S.vfBar.w'); return [b.x0 >= a.x1 && b.x1 <= e && x.x1 <= e && x.x0 >= e - 705, a, b, x, e]; };
        { const r = await inBar(); ok('VF — 단위·더한 줄이 제목 바 폭 안', r[0], r); } await shot('kind-vf');
        await c.call('paint_forecast', { kind: 'tm', pick: 2 }); const kp = await st(); ok('VF 에서 다른 기온 — 한 줄 제목이 따라 바뀐다', kp[0] !== kv[0] && /기온$/.test(kp[0]) && kp[1] === '℃', [kv, kp]); await c.call('undo');
        const kt = await kind('2158x1214'); ok('VF → 터치: 다시 두 줄', String(kt) === String(k0), kt); ok('터치 — 더한 줄이 화면 안', await ev('(() => { const r = itemRect("text", S.texts.find((t) => t.id[0] === "x").id); return r.x0 >= 0 && r.x1 <= 2158 && r.y1 <= 1214; })()')); await shot('kind-touch');
        const kn = await kind('1920x1080'); ok('터치 → 노말: 그대로', String(kn) === String(k0), kn); await shot('kind-normal');
        await c.call('set_texts', { date: '내일 12월 23일(수)', title: '전국 초미세먼지 예보 등급' }); const kl = await kind('1920x1080-vf'); { const r = await inBar(); ok('VF — 아주 긴 제목도 제목 바 안(글자를 줄인다)', r[0] && kl[0] === '내일 12월 23일(수) 전국 초미세먼지 예보 등급', [kl, r]); } await shot('kind-vf-long');
        await kind('1920x1080'); await ev('(() => { S.texts = S.texts.filter((t) => t.id[0] !== "x"); renderTexts(); })()'); await c.call('paint_forecast', { kind: 'tm', pick: 1 });   // 뒤 단계(도시 숫자)가 쓸 기온
      }
      ok('바람을 칠했다가 기온 — 바람 범례가 안 남음', /m\/s/.test(g0) && !/m\/s/.test(await ev('document.querySelector("#L_legend").textContent')), g0);
      await c.call('zoom_map', { regions: ['강원'] }); r = await c.call('label_values', { regions: ['강원'] }); await shot('gangwon-values'); ok('도 이름 하나 = 그 도의 시군 모두, 이름은 짧게', !r.err && r.j.added.length === 18 && r.j.added.some((l) => l.title === '고성') && r.j.added.some((l) => l.title === '춘천') && !(await clash()).length, [r.text.slice(0, 700), await clash()]); await c.call('zoom_map', { reset: true }); }
    await c.call('load_forecast', { kind: 'pty' }); await c.call('paint_forecast', { kind: 'pty', pick: 1 });
    r = await c.call('paint_regions', { items: [{ regions: ['서울'], color: '빨강' }] }); ok('격자에 가림 알림', !r.err && /hide_grid/.test(r.j.warning || ''), r.text);
    r = await c.call('load_air', { kind: 'fc_pm10' }); ok('미세먼지 예보', !r.err && r.j.choices.length, [r.ms, r.text.slice(0, 600)]);
    if (r.j && r.j.choices.length > 1) { r = await c.call('load_air', { kind: 'fc_pm10', pick: 1 }); ok('다른 날로', !r.err && r.ms < 3000, [r.ms, r.text.slice(0, 300)]); } await shot('dust-forecast');
    const u3 = await u(); r = await c.call('load_air', { kind: 'fc_pm10', pick: 0, labels: true }); ok('미세먼지 예보 — 등급 라벨 켜기·겹침 없음', !r.err && r.j.number_labels > 10 && !(await clash()).length && (await u()) === u3 + 1, [r.ms, r.text.slice(0, 300)]); await shot('dust-labels');
    r = await c.call('load_air', { kind: 'fc_pm10', pick: 0, labels: false }); ok('등급 라벨 끄기', !r.err && r.j.number_labels === 0, r.text.slice(0, 200));
    r = await c.call('load_air', { kind: 'pm25' }); ok('초미세먼지 농도', !r.err, [r.ms, r.text.slice(0, 400)]);
    }
  }

  if (!LIVE) {
    // ---- 색 바뀌기 애니메이션 · 서울 지도 CG 종류 바꾸기(12-24) ----
    await c.call('set_scene', { map: 'seoul', cg: 'normal' }); await ev('S.labels = []; S.anim.tracks = []; S.seoulAt = undefined; setSeoulDefaultView(); renderAll(); 1');
    const Z = "(g) => zoneEls.get(curZones().find((z) => z.gu === g).id)[0].el.getAttribute('fill')", at = (t) => ev(`(() => { renderAnimFrame(${t}); const f = ${Z}, r = ['송파구', '강동구', '양천구', '은평구'].map(f); animOff(); return r; })()`), n0 = await ev('undoStack.length');
    r = await c.call('animate_colors', { steps: [{ regions: ['송파', '강남', '서초'] }, { regions: ['강동', '동작', '성동', '용산', '광진', '마포', '중구'] }, { regions: ['영등포', '양천'] }], from: '옅은 빨강', to: '파랑', rest_color: '빨강' });
    const cc = r.err ? [] : r.j.color_changes; ok('색 바뀌기 애니메이션 — 세 묶음 차례로, 되돌리기 한 칸', cc.length === 3 && cc[1].start > cc[0].end && cc[2].start > cc[1].end && (await ev('undoStack.length')) === n0 + 1, r.text.slice(0, 400));
    if (cc.length === 3) {
      const a = await at(cc[0].start - 0.1), b = await at((cc[0].start + cc[0].end) / 2), d = await at(cc[2].start - 0.05), e = await at(r.j.duration);
      ok('장면 — 앞 색 → 가운데 색 → 차례로 파랑, 나머지는 빨강 / 한 번에 1초', a[0] === '#FD978F' && a[3] === '#FA2E1E' && cc.every((x) => Math.abs(x.end - x.start - 1) < 0.02) && /^#/.test(b[0]) && ![a[0], d[0]].includes(b[0]) && b[1] === '#FD978F' && d[0] === '#0C46DC' && d[1] === '#0C46DC' && d[2] === '#FD978F' && e[2] === '#0C46DC' && e[3] === '#FA2E1E', [a, b, d, e]);
      r = await c.call('label_regions', { items: [{ region: '강동구' }] }); ok('나중에 단 이름표도 그 지역이 바뀔 때', !r.err && Math.abs((await ev("S.anim.tracks.find((x) => x.kind === 'label').start")) - cc[1].start) < 0.02);
      r = await c.call('view_screen', { times: [cc[0].start - 0.1, (cc[0].start + cc[0].end) / 2, cc[2].end] }); ok('여러 시각의 장면 한 장', !r.err && r.img && r.img.length > 50000 && (await ev("animT == null")), r.text);
      if (SHOTS && r.img) fs.writeFileSync(path.join(SHOTS, 'anim.png'), Buffer.from(r.img, 'base64'));
      r = await c.call('set_animation', { action: 'play' }); await sleep(700); ok('앱에서 재생', !r.err && (await ev("animPlaying && animT > 0 && $('#timeline').classList.contains('on')")), r.text.slice(0, 200)); await c.call('set_animation', { action: 'stop' }); await ev("$('#tlClose').click()");
    }
    const look = () => ev('({ m: S.map, bg: S.bg, lab: S.labScale, t: S.texts.filter((x) => !x.off && x.txt).map((x) => x.txt).join(" "), l: S.labels.map((x) => [x.x, x.y]) })'), v0 = await look();
    await c.call('set_scene', { cg: 'vf' }); const v1 = await look(); ok('서울 — 노말 VF 는 배경판 안, 라벨도 함께', v1.bg === 'bgVfDark' && v1.m.x - 549 * v1.m.s > 1118 && v1.m.x + 549 * v1.m.s < 1823 && v1.l.every((p) => p[0] > 1118 && p[0] < 1823), v1);
    await c.call('set_scene', { cg: 'normal' }); const v2 = await look(); ok('서울 — 다시 노말 CG 면 배경·제목·지도·라벨 모두 처음 그대로', v2.bg === v0.bg && v2.lab === v0.lab && v2.t === v0.t && JSON.stringify(v2.m) === JSON.stringify(v0.m) && v2.l.every((p, i) => Math.hypot(p[0] - v0.l[i][0], p[1] - v0.l[i][1]) < 0.3), [v0, v2]);
  }

  if (HOLD) { console.log(JSON.stringify({ hold: HOLD, exe, codexHome: codex, fails })); await sleep(HOLD * 1000); }

  // ---- 끄기 ----
  await ev('wcgDesktop.llmSet(false)'); r = await c.call('get_status'); ok('끄면 안내', r.err && /AI 연결/.test(r.text), r.text);
  await ev('wcgDesktop.llmSet(true)'); r = await c.call('get_status'); ok('다시 켜면 그대로 이어짐', !r.err, r.text.slice(0, 100));
  await ev('wcgDesktop.llmCodex(false)'); ok('연결 풀기 — 설정이 처음 그대로', fs.readFileSync(path.join(codex, 'config.toml'), 'utf8').trimEnd() === before.trimEnd(), fs.readFileSync(path.join(codex, 'config.toml'), 'utf8'));
  ok('화면 오류 없음', !errors.length, errors);
  c.p.stdin.end();
  ok('입력이 닫히면 다리도 끝남', await Promise.race([new Promise((res) => c.p.on('exit', () => res(true))), sleep(5000).then(() => false)]));
  clearInterval(keep); ws.close();
})().catch((e) => { fails.push('점검기 오류: ' + (e && e.stack || e)); }).finally(() => {
  kill();
  console.log(JSON.stringify({ ok: !fails.length, fails, steps: steps.map((s) => `${s.ok ? 'O' : 'X'} ${s.name}${(LIVE || MIN) && s.more !== undefined ? ' ' + JSON.stringify(s.more).slice(0, 420) : ''}`) }, null, 1));
  process.exit(fails.length ? 1 : 0);
});
