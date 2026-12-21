#!/usr/bin/env node
'use strict';
// AI 연결 다리(WeatherCG-LLM.exe) 굽기 — 윈도에 있는 .NET Framework 4 csc 로 desktop/llm-bridge/Bridge.cs 를 컴파일한다(업데이트 진행 창 tools/build-update-ui.cjs 와 같은 길).
// 설치판 빌드(tools/build-installer.cjs)가 커밋에서 꺼낸 원본으로 부르고, 개발판은 [Codex에 연결하기]를 누를 때 없으면 메인이 부른다. 손으로:
//
//   node tools/build-llm-bridge.cjs [--out=<exe>] [--src=<desktop/llm-bridge 폴더>]   (기본 --out = desktop\helper\WeatherCG-LLM.exe — Git 제외 폴더)
//
// 굽고 나서 initialize 한 번을 실제로 주고받아 본다(check).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { findCsc } = require('./build-update-ui.cjs');

const ROOT = path.resolve(__dirname, '..');
const LLM_EXE = 'WeatherCG-LLM.exe';   // desktop/llm-link.js EXE 와 같게
const REFS = ['System.dll', 'System.Core.dll', 'System.Web.Extensions.dll'];

// csc 인자(순수 — 시험용). winexe = 켜질 때 검은 창이 안 뜬다(표준 입출력은 부모가 준 것을 그대로 쓴다)
function cscArgs(o) {
  const a = ['/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/codepage:65001', '/utf8output', '/warn:4', `/out:${o.out}`];
  if (o.icon) a.push(`/win32icon:${o.icon}`);
  for (const r of REFS) a.push(`/reference:${path.join(o.dir, r)}`);
  a.push(path.join(o.src, 'Bridge.cs'));
  return a;
}
// 구운 exe 에 initialize 를 한 번 보내 답을 본다
function checkBridge(exe) {
  const q = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } } }) + '\n';
  const r = spawnSync(exe, [], { input: q, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  try { const j = JSON.parse(String(r.stdout || '').trim().split('\n')[0]); return { ok: j.id === 1 && j.result.serverInfo.name === 'weathercg' && j.result.protocolVersion === '2025-06-18' }; }
  catch (e) { return { ok: false, error: `답 없음(종료 ${r.status}) ${String(r.stderr || '').slice(0, 200)}` }; }
}
// 굽기 → { ok, out, bytes, sha256, log } (실패면 ok:false·log)
function buildLlmBridge(o = {}) {
  const src = path.resolve(o.src || path.join(ROOT, 'desktop', 'llm-bridge'));
  const out = path.resolve(o.out || path.join(ROOT, 'desktop', 'helper', LLM_EXE));
  const icon = path.join(path.dirname(path.dirname(src)), 'icon.ico');
  if (!fs.existsSync(path.join(src, 'Bridge.cs'))) return { ok: false, log: '다리 원본(Bridge.cs)이 없음: ' + src };
  const c = findCsc();
  if (!c) return { ok: false, log: '.NET Framework 4 C# 컴파일러(csc.exe)를 못 찾았습니다' };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tmp = out + '.building-' + process.pid + '.exe';
  const r = spawnSync(c.csc, cscArgs({ dir: c.dir, src, out: tmp, icon: fs.existsSync(icon) ? icon : null }), { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  const log = String(r.stdout || '') + String(r.stderr || '');
  if (r.error || r.status !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); return { ok: false, log: 'csc 실패(' + (r.error ? r.error.message : r.status) + ')\n' + log }; }
  const check = o.check === false ? null : checkBridge(tmp);
  if (check && !check.ok) { fs.rmSync(tmp, { force: true }); return { ok: false, log: '구운 다리 점검 실패: ' + JSON.stringify(check) + '\n' + log }; }
  fs.rmSync(out, { force: true });
  fs.renameSync(tmp, out);
  const buf = fs.readFileSync(out);
  return { ok: true, out, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), check, log: log.trim() };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : ''; };
  const r = buildLlmBridge({ out: opt('out'), src: opt('src') });
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
module.exports = { LLM_EXE, REFS, cscArgs, checkBridge, buildLlmBridge };
