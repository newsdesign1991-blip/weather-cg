// 기상청 특보구역 번호가 앱 지도와 맞는지 본다 — node tools/check-wrn-zones.cjs   (인터넷 필요, 몇 초)
// 기상청은 구역 번호를 예고 없이 바꾼다(2026-11-25 전남·광주 34곳이 한 번에 바뀌어 지도에서 통째로 빠졌다). 어긋나면 목록을 찍고 1로 끝난다.
// 고칠 곳: 번호만 바뀜 → js/warnings.js WRN_ID_NOW · 나뉨 → WRN_SPLIT 또는 지도(build/05-warn-zones.js)
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..'), read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// reg = wrn_reg 응답 글, tm = 'YYYYMMDDHHMM' → 지금 쓰는 맨 아래 구역 가운데 앱이 못 그리는 것 [{ id, name }]
function missingZones(reg, tm) {
  const w = { window: {} }; vm.createContext(w); vm.runInContext(read('map-data.js'), w);
  const src = read('js/warnings.js'), a = src.indexOf('const WRN_ID_NOW'), b = src.indexOf('function wrnJoinSplit');
  const { ids, split } = vm.runInContext(`(() => { ${src.slice(a, b)}; return { ids: WRN_ID_NOW, split: WRN_SPLIT }; })()`, w);
  const M = w.window.KOREA_MAP, known = new Set([...M.styles.warn.zones, ...M.sea].map((z) => z.id)), parts = new Set(Object.values(split).flatMap((v) => v.slice(1)));
  const rows = String(reg).split(/\r?\n/).filter((l) => /^[LS]\d{7}\s/.test(l)).map((l) => { const p = l.trim().split(/\s+/); return { id: p[0], st: p[1], ed: p[2], up: p[4], name: p[5] }; }).filter((r) => r.st <= tm && r.ed > tm);
  const ups = new Set(rows.map((r) => r.up));
  return { total: rows.length, missing: rows.filter((r) => !ups.has(r.id) && !/^S2/.test(r.id) && !known.has(ids[r.id] || r.id) && !parts.has(r.id)).map(({ id, name }) => ({ id, name })) };   // S2 = 평수구역·연안바다(지도에 안 그림)
}
module.exports = { missingZones };

if (require.main === module) (async () => {
  const src = read('js/warnings-apply.js'), key = /DEFAULT_API_KEY = '([^']+)'/.exec(src)[1], base = /API_BASE = '([^']+)'/.exec(src)[1];
  let t = '';
  for (let i = 0; i < 3 && !t; i++) try {
    const r = await fetch(`${base}wrn_reg.php?tmfc=0&authKey=${key}`, { signal: AbortSignal.timeout(20000) }), b = Buffer.from(await r.arrayBuffer());
    t = b.toString('utf8'); if (t.includes('\uFFFD')) t = new TextDecoder('euc-kr').decode(b);
  } catch (e) { /* 기상청이 가끔 요청을 붙잡는다 — 다시 */ }
  const d = new Date(Date.now() + 9 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 12), { total, missing } = missingZones(t, d);
  if (total < 200) { console.error('기상청 구역표를 받지 못했어요 — 잠시 뒤 다시'); process.exit(2); }
  if (!missing.length) { console.log(`특보구역 ${total}개 — 앱 지도와 모두 맞음`); return; }
  console.error(`앱 지도에 없는 특보구역 ${missing.length}곳:\n` + missing.map((m) => `  ${m.id} ${m.name}`).join('\n')); process.exit(1);
})();
