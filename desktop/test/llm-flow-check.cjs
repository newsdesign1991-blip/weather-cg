// AI 연결 끝까지 점검(12-21) — 앱(점검 모드, 숨김 창)을 띄우고 설정에서 켜고 Codex 설정에 등록한 뒤, 그 설정에 적힌 다리 exe 를
// Codex 처럼 표준 입출력(MCP)으로 부려 본다. 사용자 앱·사용자 Codex 설정(~/.codex)은 건드리지 않는다(임시 사용자 폴더·임시 CODEX_HOME).
// 사용: node desktop/test/llm-flow-check.cjs [--net] [--min] [--shots=<폴더>] [--hold=<초>]
//  - 기본: 인터넷 없이 되는 것(켜기·등록·시작 화면·칠하기·글자·되돌리기·화면·저장·끄기) — 약 30초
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
const NET = args.includes('--net'), MIN = args.includes('--min'), SHOTS = opt('shots', ''), HOLD = +opt('hold', 0) || 0;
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
  app = spawn(ELECTRON, ['.', `--remote-debugging-port=${port}`], {
    cwd: DESK, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    env: { ...process.env, WCG_APP_DIR: ROOT, WCG_TEST: '1', WCG_TEST_SIZE: '1600x900', WCG_TEST_CODEX_HOME: codex, ...(MIN ? { WCG_TEST_SHOW: '1' } : {}), ...(NET ? { WCG_TEST_DATA_FETCH: '1', WCG_TEST_DATA_KEY: '1' } : {}) },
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

  // ---- MCP ----
  const c = mcp(exe);
  const init = await c.req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } });
  ok('initialize', init.result && init.result.serverInfo.name === 'weathercg' && init.result.protocolVersion === '2025-06-18' && /get_status/.test(init.result.instructions), init);
  c.note('notifications/initialized');
  const tools = (await c.req('tools/list')).result.tools; ok('tools/list', tools.length >= 15 && tools.every((t) => t.inputSchema && t.annotations), tools.length);
  ok('모르는 요청은 오류', (await c.req('resources/list')).error.code === -32601);

  let r = await c.call('get_status'); ok('시작 화면 상태', !r.err && r.j.screen === '시작 화면' && r.j.previous_work === false, r.text);
  r = await c.call('paint_regions', { items: [{ regions: ['서울'], color: '빨강' }] }); ok('시작 화면에서 칠하기는 거절', r.err && /set_scene/.test(r.text), r.text);
  r = await c.call('set_scene', { map: 'sgg' }); ok('시작엔 둘 다 있어야', r.err && /cg 와 map/.test(r.text), r.text);
  r = await c.call('set_scene', { map: 'sgg', cg: 'normal' }); ok('장면 시작', !r.err && r.j.map === 'sgg' && r.j.cg === '노말 CG', r.text.slice(0, 300));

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
  const many = await Promise.all([c.call('get_status'), c.call('find_regions', {}), c.call('nope'), c.call('get_status')]);
  ok('한꺼번에 불러도 차례로', many[0].j && many[1].j && many[2].err && many[3].j, many.map((x) => x.text.slice(0, 60)));

  if (NET) {
    const { createWnsServer } = require('../wns/server');
    wns = createWnsServer({ ffmpegPath: 'ffmpeg', framesDir: path.join(home, 'frames'), fontsDirs: [], helperVer: 9999, aeDryRun: true, log: () => {} });
    const hp = await wns.listen(0, '127.0.0.1');
    await ev(`(() => { const f = window.fetch.bind(window), h = WNS_HELPER; window.fetch = (u, o) => f(typeof u === 'string' && u.startsWith(h) ? 'http://127.0.0.1:${hp}' + u.slice(h.length) : u, o); return h; })()`);
    const shot = async (nm) => { if (!SHOTS) return; const v = await c.call('view_screen', { width: 1280 }); fs.mkdirSync(SHOTS, { recursive: true }); if (v.img) fs.writeFileSync(path.join(SHOTS, nm + '.png'), v.img); };
    const u = async () => ev('undoStack.length');
    r = await c.call('load_warnings', { sea: false }); ok('특보 불러와 칠하기', !r.err && r.j.result, [r.ms, r.text.slice(0, 700)]); await shot('warnings');
    r = await c.call('load_warnings', { at: '2026-08-05 14:00' }); ok('지난 시각 특보', !r.err && r.j.warnings.length, [r.ms, r.text.slice(0, 500)]); await shot('warnings-past');
    const b = await c.call('load_bulletin'); ok('통보문 목록', !b.err, [b.ms, b.text.slice(0, 700)]);
    if (b.j && b.j.choices && b.j.choices.length) { const u1 = await u(); r = await c.call('paint_bulletin', { pick: 0 }); ok('통보문 칠하기 · 되돌리기 한 칸', !r.err && (await u()) === u1 + 1, [r.ms, r.text.slice(0, 500)]); await shot('bulletin'); }
    r = await c.call('load_forecast', { kind: 'tm' }); ok('기온 목록', !r.err && r.j.choices.length, [r.ms, r.text.slice(0, 500)]);
    r = await c.call('paint_forecast', { kind: 'tm', pick: 0 }); ok('기온 칠하기', !r.err, [r.ms, r.text.slice(0, 500)]); ok('앞서 본 특보 범례가 안 남음', !/폭염|열대야|풍랑/.test(await ev('document.querySelector("#L_legend").textContent'))); await shot('temp');
    r = await c.call('paint_forecast', { kind: 'pty', pick: 0 }); ok('다른 항목은 목록 먼저', r.err && /load_forecast/.test(r.text), r.text);
    r = await c.call('load_forecast', { kind: 'pty' }); ok('비·눈 목록(다시 안 받음)', !r.err && r.ms < 3000, [r.ms, r.text.slice(0, 300)]);
    r = await c.call('paint_forecast', { kind: 'pty', pick: 1 }); ok('비·눈 칠하기', !r.err, [r.ms, r.text.slice(0, 500)]);
    r = await c.call('paint_regions', { items: [{ regions: ['서울'], color: '빨강' }] }); ok('격자에 가림 알림', !r.err && /hide_grid/.test(r.j.warning || ''), r.text);
    r = await c.call('load_air', { kind: 'fc_pm10' }); ok('미세먼지 예보', !r.err && r.j.choices.length, [r.ms, r.text.slice(0, 600)]);
    if (r.j && r.j.choices.length > 1) { r = await c.call('load_air', { kind: 'fc_pm10', pick: 1 }); ok('다른 날로', !r.err && r.ms < 3000, [r.ms, r.text.slice(0, 300)]); } await shot('dust-forecast');
    r = await c.call('load_air', { kind: 'pm25' }); ok('초미세먼지 농도', !r.err, [r.ms, r.text.slice(0, 400)]);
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
  console.log(JSON.stringify({ ok: !fails.length, fails, steps: steps.map((s) => `${s.ok ? 'O' : 'X'} ${s.name}${(NET || MIN) && s.more !== undefined ? ' ' + JSON.stringify(s.more).slice(0, 420) : ''}`) }, null, 1));
  process.exit(fails.length ? 1 : 0);
});
