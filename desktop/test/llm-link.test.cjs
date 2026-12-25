// AI 연결(Codex) 메인 쪽 — desktop/llm-link.js: Codex 설정에 우리 묶음만 넣고 빼기, 파이프(토큰·한 번에 하나·끄기), 이미지 저장(덮어쓰기 없음),
// 다리 exe(구워진 것이 있을 때만 — tools/build-llm-bridge.cjs) 왕복. 진짜 앱까지 = desktop/test/llm-flow-check.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const L = require('../llm-link');
const T = require('../llm-tools');

const BUILT = path.join(__dirname, '..', 'helper', L.EXE);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('x')]);
function make(t, more) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wcg-llm-t-')), dir = path.join(home, 'llm'), codexHome = path.join(home, 'codex'), sent = [];
  fs.mkdirSync(codexHome);
  const src = path.join(home, 'src.exe'); fs.writeFileSync(src, 'EXE-1');
  const o = { dir, exeSrc: src, codexHome, imagesDir: path.join(home, 'img'), version: '9.9.9', send: (id, name, args) => { sent.push({ id, name, args }); return true; }, log: () => {}, ...more };
  const l = L.createLlmLink(o);
  t.after(() => { l.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });   // 닫은 뒤 지운다 — 거꾸로면 지우기가 실패할 때 파이프가 남아 시험이 안 끝난다
  return { l, o, home, dir, codexHome, src, sent, cfg: path.join(codexHome, 'config.toml'), link: () => JSON.parse(fs.readFileSync(path.join(dir, 'link.json'), 'utf8')) };
}
const ask = (link, name, args, token) => new Promise((res) => {
  const s = net.connect('\\\\.\\pipe\\' + link.pipe); let b = '';
  s.on('data', (d) => { b += d; }); s.on('error', () => res(null)); s.on('close', () => res(b ? JSON.parse(b) : null));
  s.write((token == null ? link.token : token) + '\n' + JSON.stringify({ params: { name, arguments: args || {} } }) + '\n');
});
const until = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 10)); } return false; };

test('Codex 설정 — 우리 묶음만 넣고 빼고, 다른 줄은 그대로', () => {
  const others = ['model = "x"', '', '# 설명', '[mcp_servers.other]', "command = 'a'", '', '[projects."d:\\\\x"]', 'trust_level = "trusted"', ''];
  for (const eol of ['\n', '\r\n']) {
    const a = others.join(eol), r = L.tomlAdd(a, 'C:\\앱 자리\\WeatherCG-LLM.exe');
    assert.ok(r.ok && r.text.startsWith(a.trimEnd()) && L.othersSame(a, r.text));
    assert.equal(L.tomlCommand(r.text), 'C:\\앱 자리\\WeatherCG-LLM.exe');
    assert.equal(r.text.includes('\r\n'), eol === '\r\n');
    assert.equal(L.tomlAdd(r.text, 'C:\\앱 자리\\WeatherCG-LLM.exe').text, r.text, '두 번 넣어도 하나');
    assert.equal(L.tomlRemove(r.text, false).trimEnd(), a.trimEnd());
  }
  // 가운데 있던 묶음도 뺀다 — 다음 묶음 위의 주석은 남긴다. 아래 묶음(늘 허용)은 다시 등록할 때 남는다
  const mid = "[a]\nx = 1\n\n[mcp_servers.weathercg]\ncommand = 'old'\n\n[mcp_servers.weathercg.tools.get_status]\napproval_mode = \"approve\"\n\n# b 설명\n[b]\ny = 2\n";
  assert.equal(L.tomlRemove(mid, false), '[a]\nx = 1\n\n# b 설명\n[b]\ny = 2\n');
  const again = L.tomlAdd(mid, "C:\\it's\\b.exe").text;
  assert.ok(/approval_mode = "approve"/.test(again) && L.tomlCommand(again) === "C:\\it's\\b.exe" && L.othersSame(mid, again));
  assert.deepEqual(L.tomlAdd('mcp_servers = { a = { command = "x" } }\n', 'e'), { ok: false, why: 'inline' });
  assert.equal(L.tomlAdd('', 'e').text.startsWith('[mcp_servers.weathercg]\n'), true);
  assert.equal(L.tomlCommand('[mcp_servers.weathercg2]\ncommand = "x"\n'), '');
  assert.equal(L.othersSame('a = 1\n', 'a = 2\n'), false);
});

test('등록·풀기 — 고치기 전 사본, 다리 복사(쓰는 중이면 비켜 두기), Codex 없으면 알림', (t) => {
  const m = make(t), before = 'model = "x"\n';
  assert.deepEqual(m.l.state(), { on: false, open: false, busy: '', last: null, codex: true, registered: false, other: false, app: false });
  fs.writeFileSync(m.cfg, before);
  assert.deepEqual(m.l.register(), { ok: true });
  assert.equal(m.l.state().registered, true);
  assert.equal(fs.readFileSync(m.cfg + '.weathercg-bak', 'utf8'), before);
  assert.equal(fs.readFileSync(m.l.exe, 'utf8'), 'EXE-1');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(m.dir, 'mcp-tools.json'), 'utf8')), JSON.parse(JSON.stringify(T.TOOLS)));
  fs.writeFileSync(m.src, 'EXE-2'); m.l.register(); assert.equal(fs.readFileSync(m.l.exe, 'utf8'), 'EXE-2', '새 판이면 다리도 새 것');
  assert.deepEqual(m.l.unregister(), { ok: true });
  assert.equal(fs.readFileSync(m.cfg, 'utf8').trimEnd(), before.trimEnd());
  // 다른 자리의 앱이 등록돼 있으면 other
  fs.writeFileSync(m.cfg, L.tomlAdd(before, 'C:\\else\\WeatherCG-LLM.exe').text);
  assert.deepEqual([m.l.state().registered, m.l.state().other], [false, true]);
  assert.equal(make(t, { codexHome: '' }).l.register().err, 'no-codex');
  assert.equal(make(t, { exeSrc: 'C:\\none.exe' }).l.register().err, 'no-bridge');
});

test('파이프 — 켠 때만, 토큰, 목록에 있는 이름만, 한 번에 하나, 끄면 끊김', async (t) => {
  const m = make(t);
  assert.equal(fs.existsSync(path.join(m.dir, 'link.json')), false);
  const s = await m.l.setOn(true); assert.ok(s.on && s.open);
  const k = m.link(); assert.match(k.pipe, /^weathercg-llm-[0-9a-f]{24}$/); assert.match(k.token, /^[0-9a-f]{48}$/);
  assert.equal(await ask(k, 'get_status', {}, 'x'.repeat(48)), null, '토큰이 틀리면 답 없이 끊는다');
  assert.equal((await ask(k, 'delete_all')).isError, true); assert.equal(m.sent.length, 0, '없는 이름은 앱에 안 넘긴다');
  const a = ask(k, 'get_status', { q: 1 }), b = ask(k, 'undo');
  assert.ok(await until(() => m.sent.length === 1)); await new Promise((r) => setTimeout(r, 60));
  assert.equal(m.sent.length, 1, '앞 명령이 끝나야 다음'); assert.ok(m.l.state().busy);
  m.l.reply(m.sent[0].id, { ok: true, text: '가', image: new Uint8Array(PNG) });
  const ra = await a; assert.equal(ra.content[0].text, '가'); assert.equal(ra.content[1].mimeType, 'image/png'); assert.ok(!ra.isError);
  assert.ok(await until(() => m.sent.length === 2)); m.l.reply(m.sent[1].id, { ok: false, text: '안 됨' });
  const rb = await b; assert.equal(rb.isError, true); assert.equal(m.l.state().last.name, 'undo');
  assert.equal(m.l.reply(999, { ok: true }), false);
  // 하는 중에 끄면 기다리던 쪽에 알리고, 연결 정보를 지운다. 다시 켜면 이름·토큰이 새것
  const c = ask(k, 'get_status'); assert.ok(await until(() => m.sent.length === 3));
  await m.l.setOn(false); assert.equal((await c).isError, true);
  assert.equal(fs.existsSync(path.join(m.dir, 'link.json')), false); assert.equal(await ask(k, 'get_status'), null);
  await m.l.setOn(true); assert.notEqual(m.link().token, k.token); assert.notEqual(m.link().pipe, k.pipe);
});

test('기억 — 켜 둔 채 껐으면 다음에 이어서, 처음이면 꺼짐. 답이 없으면 시간 초과', async (t) => {
  const m = make(t, { callMs: 80 });
  assert.equal((await m.l.start()).on, false);
  await m.l.setOn(true); m.l.close(); assert.equal(fs.existsSync(path.join(m.dir, 'link.json')), false, '앱을 끄면 연결 정보도 지운다');
  const n = L.createLlmLink(m.o); assert.equal((await n.start()).on, true);
  const r = await ask(m.link(), 'get_status'); n.close(); assert.ok(r.isError && /get_status 로 확인/.test(r.content[0].text));
  const w = make(t, { send: () => false }); await w.l.setOn(true);
  assert.match((await ask(w.link(), 'get_status')).content[0].text, /아직 준비되지/);
});

test('Codex로 시작 — 첫 글이 채워진 새 대화 주소만 연다, 앱이 없거나 못 열면 알림', async (t) => {
  const opened = []; let has = true, bad = false;
  const m = make(t, { canOpen: () => has, openUrl: async (u) => { if (bad) throw new Error('x'); opened.push(u); } });
  assert.equal(m.l.state().app, true);
  assert.deepEqual(await m.l.openCodex(), { ok: true });
  const u = new URL(opened[0]);
  assert.equal(u.protocol + '//' + u.host, 'codex://new'); assert.deepEqual([...u.searchParams.keys()], ['prompt']); assert.equal(u.searchParams.get('prompt'), T.START_TEXT);
  assert.ok(opened[0].length <= 2081, '윈도에서 여는 주소 길이 한도 — 지금 ' + opened[0].length);
  assert.ok(T.START_TEXT.includes(L.SERVER)); for (const n of T.START_TEXT.match(/\b[a-z]+_[a-z_]+\b/g)) assert.ok(T.toolOf(n), n);
  bad = true; assert.deepEqual(await m.l.openCodex(), { ok: false, err: 'open' });
  has = false; assert.deepEqual(await m.l.openCodex(), { ok: false, err: 'no-app' }); assert.equal(opened.length, 1);
  assert.deepEqual(await make(t).l.openCodex(), { ok: false, err: 'no-app' });
});

test('이미지 저장 — 폴더 안에만, 새 이름으로만, PNG 만', (t) => {
  const m = make(t), dir = m.o.imagesDir;
  const a = m.l.saveImage('내일 낮 기온', PNG), b = m.l.saveImage('내일 낮 기온', PNG);
  assert.equal(a.path, path.join(dir, '내일 낮 기온.png')); assert.equal(b.path, path.join(dir, '내일 낮 기온 (2).png'));
  for (const n of ['..\\..\\밖', 'C:\\x\\y', '../a', '', 'CON', '.', 'a'.repeat(300)]) { const r = m.l.saveImage(n, PNG); assert.ok(r.ok && path.dirname(r.path) === dir, n + ' → ' + r.path); }
  assert.deepEqual(m.l.saveImage('x', Buffer.from('<html>123')), { ok: false, err: 'not-png' });
});

test('명령 목록 — 이름·설명·성질이 있고, 지우거나 덮어쓰는 명령은 없다', () => {
  assert.equal(new Set(T.TOOLS.map((x) => x.name)).size, T.TOOLS.length);
  for (const x of T.TOOLS) {
    assert.match(x.name, /^[a-z_]{3,40}$/); assert.ok(x.title && x.description.length > 10, x.name);
    assert.equal(x.inputSchema.additionalProperties, false); assert.equal(x.annotations.destructiveHint, false);
    assert.doesNotMatch(x.name, /delete|remove|overwrite|exec|eval|shell/);
  }
  assert.equal(T.initResult('1.2.3').serverInfo.version, '1.2.3');
});

test('다리 exe — MCP 인사·목록·부르기·앱이 꺼졌을 때', { skip: !fs.existsSync(BUILT) && '다리를 아직 안 구움(node tools/build-llm-bridge.cjs)' }, async (t) => {
  const m = make(t, { exeSrc: BUILT, send: (id, name) => { setTimeout(() => m.l.reply(id, { ok: true, text: '한글 ' + name }), 5); return true; } });
  assert.equal(m.l.register().ok, true);
  const p = spawn(m.l.exe, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); let buf = ''; const got = [];
  const ended = new Promise((r) => p.on('exit', r));
  p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { got.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const req = async (id, method, params) => { p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); for (let i = 0; i < 500; i++) { const r = got.find((x) => x.id === id); if (r) return r; await new Promise((q) => setTimeout(q, 10)); } throw new Error(method + ' 답 없음'); };
  try {
  assert.equal((await req(1, 'initialize', { protocolVersion: '2025-03-26' })).result.protocolVersion, '2025-03-26');
  assert.equal((await req('글자-id', 'tools/list')).result.tools.length, T.TOOLS.length);
  assert.deepEqual((await req(2, 'ping')).result, {});
  const off = (await req(3, 'tools/call', { name: 'get_status', arguments: {} })).result; assert.ok(off.isError && /AI 연결/.test(off.content[0].text));
  await m.l.setOn(true);
  assert.equal((await req(4, 'tools/call', { name: 'get_status', arguments: { 말: '한글 "따옴표"' } })).result.content[0].text, '한글 get_status');
  assert.equal((await req(5, 'no/such')).error.code, -32601);
  } finally { p.stdin.end(); await ended; }   // 다리가 끝난 뒤 폴더를 지운다
});
