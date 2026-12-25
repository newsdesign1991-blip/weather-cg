// AI 연결(Codex) — 켜져 있는 앱에 AI 가 명령을 보낼 수 있게 하는 메인 쪽(12-21).
//   Codex ──(표준 입출력, MCP)── <userData>\llm\WeatherCG-LLM.exe(다리 — desktop/llm-bridge/Bridge.cs) ──(이름 있는 파이프)── 여기 ──(IPC)── 웹앱 js/llm-link.js
// 안전: 기본 꺼짐. 켜 둔 때만 파이프를 연다. 파이프 이름·토큰은 켤 때마다 새로 만들고 사용자 데이터 폴더의 link.json 에만 적는다(웹페이지는 파이프에 못 닿는다).
//   명령은 desktop/llm-tools.js 목록에 있는 이름만, 한 번에 하나씩. 파일은 사진 폴더 '날씨 CG' 안에 새 이름으로만 쓴다(덮어쓰기 없음).
// Codex 등록: ~/.codex/config.toml 에 [mcp_servers.weathercg] 한 묶음만 넣고 뺀다. 고치기 전에 config.toml.weathercg-bak 으로 베껴 둔다. 다른 줄은 한 글자도 안 바꾼다.
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { TOOLS, toolOf, initResult, START_TEXT } = require('./llm-tools');

const EXE = 'WeatherCG-LLM.exe';            // tools/build-llm-bridge.cjs LLM_EXE 와 같게
const SERVER = 'weathercg';                 // Codex 설정 묶음 이름
const CALL_MS = 170000;                     // 웹앱 답 기다리기(Codex 쪽 tool_timeout_sec 180 보다 짧게)
const MAX_REQ = 1024 * 1024;

// ---------- Codex 설정(TOML) — 우리 묶음만 넣고 빼기(순수 함수) ----------
const HEAD_RE = /^\s*\[{1,2}\s*([^\]]+?)\s*\]{1,2}\s*(?:#.*)?$/;
const headKey = (line) => { const m = HEAD_RE.exec(line); return m ? m[1].replace(/\s*\.\s*/g, '.').replace(/["']/g, '') : null; };
const isOurs = (key) => key === `mcp_servers.${SERVER}` || key.startsWith(`mcp_servers.${SERVER}.`);
// 우리 묶음(과 그 아래 묶음)의 줄 범위들 [시작, 끝) — 묶음 = 머리 줄부터 다음 머리 줄 앞까지
function ourBlocks(lines) {
  const out = []; let from = -1, sub = false;
  lines.forEach((l, i) => {
    const k = headKey(l); if (k == null) return;
    if (from >= 0) { out.push({ from, to: i, sub }); from = -1; }
    if (isOurs(k)) { from = i; sub = k !== `mcp_servers.${SERVER}`; }
  });
  if (from >= 0) out.push({ from, to: lines.length, sub });
  return out;
}
const tomlStr = (s) => (/['\r\n]/.test(s) ? JSON.stringify(s) : `'${s}'`);
// 적힌 다리 경로(없으면 '')
function tomlCommand(text) {
  const lines = String(text || '').split(/\r?\n/);
  for (const b of ourBlocks(lines)) if (!b.sub) for (let i = b.from + 1; i < b.to; i++) {
    const m = /^\s*command\s*=\s*(?:'([^']*)'|("(?:[^"\\]|\\.)*"))/.exec(lines[i]);
    if (m) { if (m[1] != null) return m[1]; try { return JSON.parse(m[2]); } catch (e) { return ''; } }
  }
  return '';
}
// 우리 묶음 빼기. keepSub = 아래 묶음(Codex 가 적은 '늘 허용' 등)은 남긴다
function tomlRemove(text, keepSub) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = String(text || '').split(/\r?\n/);
  for (const b of ourBlocks(lines).reverse()) {
    if (b.sub && keepSub) continue;
    let to = b.to;
    // 다음 묶음 바로 위에 붙은 주석·빈 줄은 그 묶음 것 — 남긴다
    if (to < lines.length) while (to > b.from + 1 && /^\s*(#.*)?$/.test(lines[to - 1])) to--;
    let from = b.from;
    if (to === lines.length || !lines.slice(to).some((l) => l.trim())) { while (from > 0 && !lines[from - 1].trim()) from--; lines.splice(from, lines.length - from, ''); }
    else { while (to < lines.length && !lines[to].trim()) to++; lines.splice(from, to - from); }
  }
  return lines.join(eol);
}
// 넣기 → { ok, text } | { ok:false, why }. [mcp_servers] 를 한 줄 표(mcp_servers = {…})로 적어 둔 파일은 못 고친다
function tomlAdd(text, exe) {
  text = String(text || '');
  if (/^\s*mcp_servers\s*=/m.test(text)) return { ok: false, why: 'inline' };
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const kept = tomlRemove(text, true);
  const base = kept.replace(/\s+$/, '');
  const block = [`[mcp_servers.${SERVER}]`, `command = ${tomlStr(exe)}`, 'args = []', 'startup_timeout_sec = 20', 'tool_timeout_sec = 180', 'enabled = true'].join(eol);
  return { ok: true, text: (base ? base + eol + eol : '') + block + eol };
}
// 다른 묶음은 그대로인가 — 빈 줄을 빼고 우리 것 아닌 줄만 견준다
function othersSame(a, b) {
  const rest = (t) => tomlRemove(String(t || ''), false).split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).join('\n');
  return rest(a) === rest(b);
}

const writeAtomic = (file, data) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); };
const sha = (f) => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch (e) { return ''; } };
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } };
const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch (e) { return false; } };

// 파일 이름 — 윈도에서 못 쓰는 글자·예약 이름·긴 이름 막기(경로 구분자도 빠진다)
function safeName(s) {
  let n = String(s == null ? '' : s).normalize('NFC').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '');
  n = [...n].slice(0, 80).join('').replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) n += '_';
  return n || '날씨 CG';
}

// o = { dir(<userData>\llm), exeSrc(구운 다리), buildExe?()(개발판 — 없으면 굽기), codexHome(~/.codex 또는 ''), imagesDir, version, send(번호, 이름, 인자)(웹앱에 넘기기 — 못 넘기면 false),
//       changed?(상태)(설정 화면 새로), canOpen?()(Codex 앱이 깔려 codex: 주소를 받나), openUrl?(주소)(주소 열기), log? }
function createLlmLink(o) {
  const log = o.log || (() => {});
  const file = (n) => path.join(o.dir, n);
  const exe = file(EXE), linkFile = file('link.json'), setFile = file('setting.json');
  let server = null, token = '', on = false, seq = 0, busy = '', last = null, chain = Promise.resolve(), closed = false;
  const waiting = new Map(), socks = new Set();
  const configFile = () => (o.codexHome ? path.join(o.codexHome, 'config.toml') : '');
  const readConfig = () => { try { return fs.readFileSync(configFile(), 'utf8'); } catch (e) { return null; } };

  const canOpen = () => { try { return !!(o.openUrl && o.canOpen && o.canOpen()); } catch (e) { return false; } };
  function state() {
    const cmd = o.codexHome ? tomlCommand(readConfig() || '') : '';
    return {
      on, open: !!server, busy, last, codex: !!o.codexHome && isDir(o.codexHome),
      registered: !!cmd && path.resolve(cmd).toLowerCase() === path.resolve(exe).toLowerCase() && isFile(exe),
      other: !!cmd && path.resolve(cmd).toLowerCase() !== path.resolve(exe).toLowerCase(),   // 다른 자리(개발판 ↔ 설치판)의 다리가 적혀 있음
      app: canOpen(),
    };
  }
  const changed = () => { try { if (o.changed && !closed) o.changed(state()); } catch (e) { /* 창 없음 */ } };

  // ---- 다리 놓기: exe 복사(쓰는 중이면 이름을 바꿔 비켜 두고) + 명령 목록 글 ----
  function writeParts() {
    fs.mkdirSync(o.dir, { recursive: true });
    writeAtomic(file('mcp-init.json'), JSON.stringify(initResult(o.version)));
    writeAtomic(file('mcp-tools.json'), JSON.stringify(TOOLS));
  }
  function putExe() {
    let src = o.exeSrc;
    if (!isFile(src) && o.buildExe) { const r = o.buildExe(); if (!r || !r.ok) { log('다리 굽기 실패: ' + (r && r.log)); return false; } src = r.out || src; }
    if (!isFile(src)) return false;
    for (const f of fs.readdirSync(o.dir)) if (/^WeatherCG-LLM\.old-\d+\.exe$/.test(f)) { try { fs.unlinkSync(file(f)); } catch (e) { /* 아직 쓰는 중 */ } }
    if (isFile(exe) && sha(exe) === sha(src)) return true;
    try { fs.copyFileSync(src, exe); }
    catch (e) {   // Codex 가 옛 다리를 쓰는 중 — 도는 exe 도 이름은 바꿀 수 있다
      try { fs.renameSync(exe, file(`WeatherCG-LLM.old-${Date.now()}.exe`)); fs.copyFileSync(src, exe); }
      catch (e2) { log('다리 복사 실패: ' + e2.message); return isFile(exe); }
    }
    return true;
  }

  // ---- 파이프 ----
  const text = (t, isError) => ({ content: [{ type: 'text', text: String(t) }], ...(isError ? { isError: true } : {}) });
  function runCall(name, args) {
    return new Promise((resolve) => {
      const id = ++seq;
      const t = setTimeout(() => { waiting.delete(id); resolve(text('시간이 너무 오래 걸려 기다리기를 멈췄어요. 앱에서는 아직 하는 중일 수 있으니 get_status 로 확인하세요.', true)); }, o.callMs || CALL_MS);
      waiting.set(id, (r) => { clearTimeout(t); waiting.delete(id); resolve(r); });
      let sent = false;
      try { sent = o.send(id, name, args) !== false; } catch (e) { sent = false; }
      if (!sent) waiting.get(id)(text('앱 화면이 아직 준비되지 않았어요. 잠시 뒤 다시 부르세요.', true));
    });
  }
  // 웹앱의 답 { ok, text, image?(Uint8Array PNG) } → MCP result
  function reply(id, r) {
    const f = waiting.get(+id); if (!f) return false;
    const out = text(r && r.text != null ? r.text : '', !(r && r.ok));
    if (r && r.image && r.image.byteLength) out.content.push({ type: 'image', mimeType: 'image/png', data: Buffer.from(r.image).toString('base64') });
    f(out); return true;
  }
  async function handle(reqText) {
    let q; try { q = JSON.parse(reqText); } catch (e) { return text('요청을 읽지 못했어요', true); }
    const p = (q && q.params) || {}, name = String(p.name || ''), tool = toolOf(name);
    if (!tool) return text(`모르는 명령이에요: ${name}`, true);
    const args = p.arguments && typeof p.arguments === 'object' && !Array.isArray(p.arguments) ? p.arguments : {};
    // 한 번에 하나씩 — 앞 명령이 끝난 뒤 차례로
    const job = chain.then(async () => {
      if (!on || closed) return text('AI 연결이 꺼졌어요', true);
      busy = tool.title; changed();
      try { return await runCall(name, args); }
      finally { busy = ''; last = { name, title: tool.title, at: Date.now() }; changed(); }
    });
    chain = job.catch(() => {});
    return job;
  }
  const tokenOk = (t) => { const a = Buffer.from(String(t)), b = Buffer.from(token); return a.length === b.length && b.length > 0 && crypto.timingSafeEqual(a, b); };
  function onSock(s) {
    socks.add(s); s.on('close', () => socks.delete(s)); s.on('error', () => {});
    const bufs = []; let size = 0, done = false;
    s.on('data', (d) => {
      if (done) return;
      bufs.push(d); size += d.length;
      if (size > MAX_REQ) { done = true; s.destroy(); return; }
      if (!d.includes(10)) return;
      const lines = Buffer.concat(bufs).toString('utf8').split('\n');
      if (!tokenOk(lines[0])) { done = true; s.destroy(); return; }
      if (lines.length < 3) return;   // 토큰 줄 + 요청 줄이 다 와야 한다
      done = true;
      handle(lines[1]).catch((e) => text('앱에서 문제가 생겼어요: ' + (e && e.message), true)).then((r) => { try { s.end(JSON.stringify(r) + '\n'); } catch (e) { /* 끊김 */ } });
    });
  }
  function open() {
    if (server) return Promise.resolve(true);
    return new Promise((resolve) => {
      const name = 'weathercg-llm-' + crypto.randomBytes(12).toString('hex');
      token = crypto.randomBytes(24).toString('hex');
      const sv = net.createServer(onSock);
      sv.once('error', (e) => { log('파이프 열기 실패: ' + e.message); resolve(false); });
      sv.listen('\\\\.\\pipe\\' + name, () => {
        server = sv;
        try { fs.mkdirSync(o.dir, { recursive: true }); writeAtomic(linkFile, JSON.stringify({ pipe: name, token })); }
        catch (e) { log('연결 정보 쓰기 실패: ' + e.message); shut(); resolve(false); return; }
        resolve(true);
      });
    });
  }
  function shut() {
    try { fs.unlinkSync(linkFile); } catch (e) { /* 없음 */ }
    token = '';
    for (const f of [...waiting.values()]) f(text('AI 연결이 꺼졌어요', true));
    const sv = server; server = null;
    if (sv) sv.close();
    setTimeout(() => { for (const s of socks) s.destroy(); }, 300).unref?.();
  }

  // ---- 켜기·끄기·등록 ----
  async function setOn(v) {
    on = !!v;
    try { fs.mkdirSync(o.dir, { recursive: true }); writeAtomic(setFile, JSON.stringify({ on })); } catch (e) { log('설정 저장 실패: ' + e.message); }
    if (on) { try { writeParts(); } catch (e) { log('명령 목록 쓰기 실패: ' + e.message); } if (!(await open())) on = false; }
    else shut();
    changed();
    return state();
  }
  // 앱을 켤 때 — 켜 둔 채 껐으면 이어서 연다. 등록해 둔 다리는 새 판으로 맞춰 둔다
  async function start() {
    let want = false;
    try { want = JSON.parse(fs.readFileSync(setFile, 'utf8')).on === true; } catch (e) { /* 처음 */ }
    try { fs.unlinkSync(linkFile); } catch (e) { /* 지난번에 갑자기 꺼짐 — 옛 정보 치우기 */ }
    if (!want) return state();
    if (isFile(exe)) { try { putExe(); } catch (e) { log(e.message); } }
    return setOn(true);
  }
  function writeConfig(next) {
    const f = configFile(), cur = readConfig();
    if (cur != null) {
      if (!othersSame(cur, next)) return { ok: false, err: 'unsafe' };   // 우리 묶음 말고 다른 것이 달라지면 쓰지 않는다
      fs.copyFileSync(f, f + '.weathercg-bak');
    }
    writeAtomic(f, next);
    return { ok: true };
  }
  function register() {
    if (!o.codexHome || !isDir(o.codexHome)) return { ok: false, err: 'no-codex' };
    try {
      writeParts();
      if (!putExe()) return { ok: false, err: 'no-bridge' };
      const a = tomlAdd(readConfig() || '', exe);
      if (!a.ok) return { ok: false, err: a.why };
      const w = writeConfig(a.text); if (!w.ok) return w;
      changed(); return { ok: true };
    } catch (e) { log('등록 실패: ' + e.message); return { ok: false, err: 'write', detail: e.message }; }
  }
  function unregister() {
    const cur = o.codexHome ? readConfig() : null;
    if (cur == null) return { ok: true };
    try { const w = writeConfig(tomlRemove(cur, false)); if (!w.ok) return w; changed(); return { ok: true }; }
    catch (e) { log('등록 풀기 실패: ' + e.message); return { ok: false, err: 'write', detail: e.message }; }
  }

  // ---- 'Codex로 시작' — Codex 앱에서 첫 글(START_TEXT)이 채워진 새 대화를 연다. 보내는 것은 사람이 한다. 웹페이지는 주소·글을 정하지 못한다 ----
  async function openCodex() {
    if (!canOpen()) return { ok: false, err: 'no-app' };
    try { await o.openUrl('codex://new?prompt=' + encodeURIComponent(START_TEXT)); return { ok: true }; }
    catch (e) { log('Codex 열기 실패: ' + (e && e.message)); return { ok: false, err: 'open' }; }
  }

  // ---- 이미지 저장 — 늘 새 이름('이름 (2).png'), 있는 파일은 안 건드린다('wx') ----
  function saveImage(name, data) {
    const b = Buffer.from(data || []);
    if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) return { ok: false, err: 'not-png' };
    try {
      fs.mkdirSync(o.imagesDir, { recursive: true });
      const base = safeName(name);
      for (let i = 1; i < 1000; i++) {
        const f = path.join(o.imagesDir, i === 1 ? `${base}.png` : `${base} (${i}).png`);
        try { fs.writeFileSync(f, b, { flag: 'wx' }); return { ok: true, path: f }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
      }
      return { ok: false, err: 'too-many' };
    } catch (e) { return { ok: false, err: 'write', detail: e.message }; }
  }
  function close() { closed = true; if (server || token) shut(); else { try { fs.unlinkSync(linkFile); } catch (e) { /* 없음 */ } } }
  return { state, setOn, start, register, unregister, openCodex, reply, saveImage, close, dir: o.dir, exe };
}

module.exports = { EXE, SERVER, createLlmLink, tomlAdd, tomlRemove, tomlCommand, othersSame, safeName };
