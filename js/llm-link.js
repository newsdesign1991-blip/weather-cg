/* [모듈] js/llm-link.js — AI 연결(Codex — 데스크톱): AI가 부른 명령을 앱 기능으로 실행(LLM_CMDS·llmRun), 지역 이름 찾기(llmResolve), 설정 메뉴 'AI 연결' 묶음(llmMenuHTML·llmWire) */
'use strict';

// 길: Codex → 다리 exe → 메인(desktop/llm-link.js) → 여기. 명령 이름·설명·인자는 desktop/llm-tools.js 와 같아야 한다(tests/llm-link.test.cjs).
// 약속(12-21): 설정에서 켠 때만 · 한 번에 하나 · 작업을 바꾸는 명령은 되돌리기 한 칸 · 파일 삭제·덮어쓰기 없음. 새 명령도 이 약속 안에서만 더한다.
// 앱 함수는 사람이 누를 때와 같은 것을 부른다(같은 안내 카드·물결·되돌리기). 실패는 throw new Error(사람 말) → AI 에게 그대로 간다.

const LLM_CG = { touch: '2158x1214', normal: '1920x1080', vf: '1920x1080-vf', team: '1920x1080-team' };
const LLM_COLORS = { 빨강: '#FA2E1E', 주황: '#F57C00', 노랑: '#FFCE00', 초록: '#2ECC4A', 하늘: '#5BC5F2', 파랑: '#0C46DC', 남: '#1B3AA0', 보라: '#7A62C8', 분홍: '#FF8FB1', 갈: '#8B5A2B', 회: '#8C8C8C', 흰: '#FFFFFF', 검정: '#000000', 연두: '#9BD64A', 청록: '#00B8B0' };
const LLM_COLOR_AS = { 빨간: '빨강', 적: '빨강', 노란: '노랑', 파란: '파랑', 녹: '초록', 핑크: '분홍', 하얀: '흰', 하양: '흰', 백: '흰', 검은: '검정', 까만: '검정', 흑: '검정', 오렌지: '주황' };
const LLM_SIDO = { 경상남: '경남', 경상북: '경북', 전라남: '전남', 전라북: '전북', 충청남: '충남', 충청북: '충북' };
// 특보 지도 구역은 시도 이름이 없다(sido = 구역 이름) → 구역코드 앞자리로 붙여 '경북 전체'·'강원 강릉'이 통하게. 예외 = 앞자리와 다른 곳
const LLM_WRN_SIDO = { L101: '경기', L102: '강원', L103: '충남', L104: '충북', L105: '전남', L106: '전북', L107: '경북', L108: '경남', L109: '제주', L110: '서울', L111: '인천', L113: '광주', L114: '대구', L117: '세종' };
const LLM_WRN_SIDO_X = { L1030100: '대전', L1010900: '인천', L1013600: '인천', L1014200: '인천', L1014300: '인천', L1070200: '대구', L1082500: '부산', L1082600: '부산', L1082700: '부산', L1082800: '울산', L1082900: '울산' };
// 바다 묶음 — '동해중부앞바다' 같은 해역 이름 → 구역코드 앞 5자리 [앞바다, 먼바다]
const LLM_SEA = { 동해중부: ['S1151', 'S1152'], 동해남부: ['S1131', 'S1132'], 서해중부: ['S1251', 'S1252'], 서해남부: ['S1231', 'S1232'], 남해동부: ['S1311', 'S1312'], 남해서부: ['S1321', 'S1322'], 제주도: ['S1323', 'S1324'], 제주도남쪽: ['S1324', 'S1324'] };
const LLM_AIR = {   // kind → 지도 종류·결과 카드·고를 것
  uv: { st: 'life', set: () => { dataPick.life.idx = 'uv'; } }, stagnation: { st: 'life', set: () => { dataPick.life.idx = 'air'; } },
  pm10: { st: 'dust', set: () => { dataPick.dust.item = 'pm10'; } }, pm25: { st: 'dust', set: () => { dataPick.dust.item = 'pm25'; } },
  fc_pm10: { st: 'dustFcst', set: () => { dataPick.dustFcst.code = 'PM10'; } }, fc_pm25: { st: 'dustFcst', set: () => { dataPick.dustFcst.code = 'PM25'; } }, fc_o3: { st: 'dustFcst', set: () => { dataPick.dustFcst.code = 'O3'; } },
};
const LLM_AIR_CARD = { life: '#lifeResult', dust: '#dustResult', dustFcst: '#dfcResult' };
const LLM_FRESH_MS = 20 * 60e3;   // 불러온 예보 목록을 다시 안 받고 쓰는 시간
const _llm = { running: '', fcAt: 0, fc: null, state: null, note: '' };
const llmDesk = () => { const d = window.wcgDesktop; return d && typeof d.llmState === 'function' && typeof d.onLlmCall === 'function' ? d : null; };
const llmNorm = (v) => String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/[\s·.,/\-()]/g, '');
const llmStem = (v) => { const n = llmNorm(v); return n.length > 2 ? n.replace(/(특별자치시|특별자치도|특별시|광역시|시|군|구)$/, '') : n; };
const llmWait = (ms) => new Promise((r) => setTimeout(r, ms));
const llmCut = (a, n) => (a.length > n ? [...a.slice(0, n), `외 ${a.length - n}곳`] : a);

// ===================== 지역 이름 → 구역 =====================
const llmZoneName = (z) => [z.sido, z.gu, z.zone].filter((v, i, a) => v && a.indexOf(v) === i).join(' ');
// '강원특별자치도'·'경상남도' → '강원'·'경남'(지금 지도에 있는 시도 이름일 때만). 특보 지도는 구역 이름이 곧 sido 라 시도 묶음이 없다
function llmSidoOf(q, sidos) {
  const n = llmNorm(q);
  if (sidos.has(n)) return n;
  const b = n.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, ''), s = LLM_SIDO[b] || b;
  return b !== n && sidos.has(s) ? s : '';
}
// '동해중부앞바다'·'서해 먼바다'·'제주도 해상' → 그 해역 구역들(특보 + 해상 지도만). 해역 이름이 아니면 []
function llmSeaOf(n, zones) {
  const m = /^(.+?)(앞바다|먼바다|전해상|해상|바다)$/.exec(n); if (!m) return [];
  const pre = new Set(); for (const [k, v] of Object.entries(LLM_SEA)) if (k === m[1] || (/^[동서남]해$/.test(m[1]) && k.startsWith(m[1]))) { if (m[2] !== '먼바다') pre.add(v[0]); if (m[2] !== '앞바다') pre.add(v[1]); }
  return zones.filter((z) => z.sea && pre.has(String(z.id).slice(0, 5)));
}
// 이름 하나 → { ids, name } 또는 { many: [후보 이름] } 또는 { none: true }. zones = 지금 지도 구역(바다 포함), extra = 산 표시(regionSearchMtnEntries)
function llmResolve(q, zones, extra) {
  const raw = String(q == null ? '' : q).trim(), n = llmNorm(raw);
  if (!n) return { none: true };
  const uniq = (zs) => [...new Map(zs.map((z) => [z.id, z])).values()];
  const pack = (zs, name) => { const u = uniq(zs); return { ids: u.map((z) => z.id), name: name || llmCut(u.map(llmZoneName), 6).join(', ') }; };
  const byId = zones.filter((z) => z.id === raw); if (byId.length) return pack(byId);
  const mtId = (extra || []).find((e) => e.ids[0] === raw); if (mtId) return { ids: mtId.ids, name: mtId.name };
  const grouped = zones.some((z) => !z.sea && z.sido && z.zone && z.sido !== z.zone);   // 특보 지도(sido = 구역 이름)면 false
  const sidos = new Set(grouped ? zones.map((z) => z.sido).filter(Boolean) : []);
  const whole = raw.replace(/\s*(전체|전역|전 지역)$/, '');
  const seas = zones.some((z) => z.sea && llmNorm(z.zone) === n) ? [] : llmSeaOf(llmNorm(whole), zones); if (seas.length) return pack(seas, llmNorm(whole));
  const sido = llmSidoOf(whole, sidos);
  if (sido) return pack(zones.filter((z) => z.sido === sido), sido + ' 전체');
  // '경남 고성' — 앞말이 시도면 그 안에서만
  const parts = whole.split(/\s+/); let pool = zones, rest = whole;
  if (parts.length > 1) { const s = llmSidoOf(parts[0], sidos); if (s) { pool = zones.filter((z) => z.sido === s); rest = parts.slice(1).join(' '); } }
  const rn = llmNorm(rest), rs = llmStem(rest);
  const gu = pool.filter((z) => z.gu && (llmNorm(z.gu) === rn || llmStem(z.gu) === rs)); if (gu.length) return pack(gu, gu[0].gu + ' 전체');
  let hit = uniq(pool.filter((z) => llmNorm(z.zone) === rn)); if (!hit.length) hit = uniq(pool.filter((z) => llmStem(z.zone) === rs));
  if (hit.length === 1 && grouped) hit = hit.concat(uniq(pool.filter((z) => !z.sea && z.sido !== hit[0].sido && rs.length >= 2 && llmNorm(z.zone).startsWith(rs))));   // 특보 지도 '고성' = 경남 고성인가 강원 고성평지·산지인가
  if (hit.length === 1) return pack(hit);
  if (hit.length > 1) return { many: hit.map(llmZoneName) };
  // '강릉' → 강릉평지·강릉산지(특보 구역), '울릉도' → 울릉도.독도
  const heads = pool.filter((z) => rs.length >= 2 && llmNorm(z.zone).startsWith(rs)), pre = uniq(heads.some((z) => !z.sea) ? heads.filter((z) => !z.sea) : heads);   // 육지 먼저
  if (pre.length && new Set(pre.map((z) => (grouped ? z.sido : ''))).size === 1) return pack(pre);
  const mt = (extra || []).filter((e) => llmNorm(e.name).includes(n)); if (mt.length === 1) return { ids: mt[0].ids, name: mt[0].name };
  const near = uniq(zones.filter((z) => llmNorm(llmZoneName(z)).includes(rs)));
  if (near.length === 1) return pack(near);
  return near.length ? { many: near.map(llmZoneName).slice(0, 12) } : { none: true };
}
// 색 — '#RRGGBB' · 색 이름(빨강·하늘색…) · 특보 이름('폭염경보')
function llmColor(c) {
  const t = String(c == null ? '' : c).trim();
  if (/^#[0-9a-f]{3}$/i.test(t)) return hex('#' + [...t.slice(1)].map((x) => x + x).join(''));
  if (hex(t)) return hex(t);
  const k = t.replace(/\s/g, '').replace(/색$/, '');
  const nm = Object.prototype.hasOwnProperty.call(LLM_COLOR_AS, k) ? LLM_COLOR_AS[k] : k;
  if (Object.prototype.hasOwnProperty.call(LLM_COLORS, nm)) return LLM_COLORS[nm];
  const w = /^(.+?)\s*(예비특보|주의보|중대경보|경보|특보)$/.exec(t); if (w) return wrnColorOf(w[1].trim(), w[2] === '특보' ? '주의보' : w[2]);
  return null;
}
// 지금 지도의 구역 — 특보 지도는 시도 이름을 붙이고, 바다는 공식 이름대로('강원중부' → '강원중부앞바다')
function llmZones() {
  if (S.style !== 'warn' && S.style !== 'warnsea') return curZones();
  const land = curZones().map((z) => ({ ...z, sido: LLM_WRN_SIDO_X[z.id] || LLM_WRN_SIDO[String(z.id).slice(0, 4)] || z.sido }));
  return S.style === 'warn' ? land : land.concat((MAP.sea || []).map((z) => ({ ...z, sido: '', sea: 1, zone: /바다$/.test(z.zone) ? z.zone : z.zone + '앞바다' })));
}

// ===================== 명령에 쓰는 도우미 =====================
// 안내 카드(.wrnResult 류)의 글 — 사람이 보는 그대로 AI 에게도
function llmCard(sel) {
  const b = $(sel); if (!b || b.hidden) return null;
  const t = (s) => { const n = b.querySelector(s); return n ? n.textContent.trim() : ''; };
  return { title: t('.wrnResT'), meta: t('.wrnResM'), lines: [...b.querySelectorAll('.wrnResL li')].map((n) => n.textContent.trim()), detail: t('.wrnResD') };
}
function llmCardErr(sel, d) { const c = llmCard(sel); return new Error(c && c.title ? [c.title, c.meta, ...c.lines, c.detail].filter(Boolean).join(' / ') : d); }
const llmText = (sel) => { const n = $(sel); return n ? n.textContent.replace(/\s+/g, ' ').trim() : ''; };
function llmNeedScene() { if (startScreenOn()) throw new Error('앱이 시작 화면이에요. set_scene 으로 CG 종류(cg)와 지도(map)를 먼저 고르세요. 어느 CG 종류인지 모르면 사용자에게 물어보세요.'); }
function llmGoStyle(st) {
  if (S.style === st) return '';
  if (!MAP.styles[st]) throw new Error('이 앱에 없는 지도예요: ' + st);
  setStyle(st); markStyleBtns();
  return `지도를 '${cardLabelOf(st)}'로 바꿈`;
}
const llmTextRole = (t) => { const s = String(t.txt || '').trim(); return TA_DATE_RE.test(s) ? 'date' : AUTO_TITLE_RE.test(s) ? 'title' : AUTO_UNIT_RE.test(s) || t.autoBlank ? 'unit' : ''; };
// 날짜·제목·단위 줄 찾기 — 글 모양으로, 아니면 기본 줄 id(t1·t2·t3)
function llmTextOf(role) {
  const list = (S.texts || []).filter((t) => t && !t.off);
  return list.find((t) => llmTextRole(t) === role) || list.find((t) => t.id === { date: 't1', title: 't2', unit: 't3' }[role] && !llmTextRole(t)) || null;
}
// 확인창(alert·confirm)이 앱을 멈추지 않게 — 동기 함수 하나 도는 동안만. 나온 글은 모아서 AI 에게
function llmQuiet(fn) {
  const a = window.alert, c = window.confirm, said = [];
  window.alert = (m) => { said.push(String(m)); };
  window.confirm = (m) => { said.push(String(m).split('\n')[0] + ' → 예로 답함'); return true; };
  try { return { r: fn(), said }; } finally { window.alert = a; window.confirm = c; }
}
const llmPrevWork = () => { const rb = $('#startResume'); return !!rb && rb.style.display !== 'none'; };   // 시작 화면의 '직전 작업 이어보기'가 있는가
const llmTexts = () => (S.texts || []).filter((t) => t && !t.off).map((t) => ({ id: t.id, text: t.txt, ...(llmTextRole(t) ? { role: llmTextRole(t) } : {}) }));
function llmStatus() {
  if (startScreenOn()) {
    const prev = llmPrevWork();
    return { screen: '시작 화면', previous_work: prev, next: prev ? "직전 작업이 남아 있어요. 이어서 할지 새로 시작할지 사용자에게 물어본 뒤 set_scene 의 previous_work 로 알려 주세요(새로 시작하면 직전 작업은 사라져요)." : 'set_scene 으로 cg 와 map 을 골라 시작하세요.' };
  }
  const by = new Map(), nameOf = new Map(llmZones().map((z) => [z.id, llmZoneName(z)]));
  const add = (o) => {
    for (const [id, c] of Object.entries(o || {})) {
      if (!nameOf.has(id)) continue;
      const k = String(c).toUpperCase(); if (!by.has(k)) by.set(k, []);
      by.get(k).push(nameOf.get(id));
    }
  };
  if (!isTyphoon()) add(fills());
  if (S.style === 'warnsea') add(S.seaFills);
  const out = {
    screen: '작업 중', cg: RES[S.res].label, size: RES[S.res].size.join('x'), map: S.style, map_name: cardLabelOf(S.style), texts: llmTexts(),
    painted: [...by].sort((a, b) => b[1].length - a[1].length).slice(0, 20).map(([color, names]) => ({ color, count: names.length, regions: llmCut(names, 12) })),
    labels: labelList().filter((b) => !b.off).slice(0, 40).map(llmLabelInfo), can_undo: undoStack.length, can_redo: redoStack.length,
  };
  if (taGridShown()) out.grid = `5km 격자 그림이 칠 위에 보이는 중(${(GF_KINDS[taGridKind(S.taGrid)] || {}).name || ''})`;
  if ((S.style === 'warn' || S.style === 'warnsea') && wrnRows.length) out.warnings = llmWarnList();
  return out;
}
// 들어온 특보 — 종류·단계마다 지역(shown = 지도에 켜 둠)
function llmWarnList() {
  const by = new Map();
  for (const r of wrnRows) {
    const k = `${r.wrn} ${r.lvl}`; if (!by.has(k)) by.set(k, { shown: !(S.wrnOff || {})[wrnKeyOf(r)], names: new Set() });
    by.get(k).names.add(r.ko || r.id);
  }
  return [...by].map(([name, v]) => ({ name, shown: v.shown, count: v.names.size, regions: llmCut([...v.names], 15) }));
}
const llmPickKey = (it) => it.key || [it.ef, it.label].join('|');
function llmHistory(fn, len, steps, verb) {
  llmNeedScene();
  const want = Math.max(1, Math.min(20, Math.round(+steps) || 1)); let n = 0;
  while (n < want && len() > 0) { fn(); n++; }
  if (!n) throw new Error('더 할 것이 없어요.');
  return { [verb]: n, can_undo: undoStack.length, can_redo: redoStack.length, map: cardLabelOf(S.style), texts: llmTexts() };
}

// ===================== 칠한 지역 → 이름 라벨(12-22) =====================
// 서울 지도는 구, 나머지는 시도로 묶는다(구역 이름이 곧 시도면 묶음 없음)
const llmBigOf = (z) => z.gu || (z.sido && z.sido !== z.zone ? z.sido : '');
// 칠한 구역 → 라벨 하나씩 [{ name, ids, color }]. 구(시도)를 통째로 거의 한 색으로 칠했으면 그 이름 하나 + 색이 다른 곳만 따로, 일부만 칠했으면 구역마다
function llmLabelGroups(zones, F) {
  const big = new Map(), out = [], one = (z) => out.push({ name: z.zone, ids: [z.id], color: F[z.id].toUpperCase() });
  for (const z of new Map(zones.map((x) => [x.id, x])).values()) { const k = llmBigOf(z) || '\n' + z.id; if (!big.has(k)) big.set(k, []); big.get(k).push(z); }
  for (const [k, zs] of big) {
    const on = zs.filter((z) => F[z.id]); if (!on.length) continue;
    const m = llmMainColor(on.map((z) => z.id), F);
    if (zs.length > 1 && on.length === zs.length && m.ids.length >= zs.length * 0.6) { out.push({ name: k, ids: m.ids, color: m.color }); on.filter((z) => !m.ids.includes(z.id)).forEach(one); } else on.forEach(one);
  }
  return out;
}
// 그중 가장 많이 칠한 색 → { color, ids }
function llmMainColor(ids, F) {
  const by = new Map(); for (const id of ids) { const c = String(F[id]).toUpperCase(); if (!by.has(c)) by.set(c, []); by.get(c).push(id); }
  const [color, list] = [...by].sort((a, b) => b[1].length - a[1].length)[0];
  return { color, ids: list };
}
// 라벨 글자색 — 연한 칠 위는 같은 계열의 아주 짙은 색, 진한 칠 위는 흰색
function llmInk(col) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), li = (h) => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  if (li(col) < 0.6) return '#FFFFFF';
  const r = RAMPS.find((x) => x.cols.some((c) => c.toUpperCase() === col.toUpperCase())), deep = r && r.cols[7];
  return deep && li(deep) < 0.25 ? deep : '#' + rgb(col).map((v) => Math.round(v * 0.22).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// 구역들의 실제 모양을 점으로 — [[x, y, 넓이]] (화면 좌표). 본토에 있으면 본토 조각만, 섬 상자에만 있으면 그 조각
function llmZonePts(ids) {
  const inv = svg.getScreenCTM().inverse(), out = [];
  for (const id of ids) {
    const all = zoneEls.get(id) || [], use = all.some((v) => !v.inset) ? all.filter((v) => !v.inset) : all;
    for (const { el: e } of use) {
      const b = e.getBBox(); if (!b.width || !b.height) continue;
      const m = inv.multiply(e.getScreenCTM()), k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1, n = Math.max(3, Math.min(20, Math.ceil(Math.max(b.width, b.height) * k / 12)));
      const w = b.width * b.height * k * k / (n * n), p = svg.createSVGPoint();
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        p.x = b.x + (i + 0.5) * b.width / n; p.y = b.y + (j + 0.5) * b.height / n;
        if (e.isPointInFill && !e.isPointInFill(p)) continue;
        const q = p.matrixTransform(m); out.push([q.x, q.y, w]);
      }
    }
  }
  return out;
}
// 라벨 자리 고르기(순수 함수). list = [{ pts, w, h, leader }], hard = 비켜야 할 상자(제목·범례·있던 라벨), busy = 라벨을 안 다는 다른 칠의 점 → 각 { x, y, ax, ay }(ax·ay = 구역 안의 한 점).
// 상자 라벨은 자기 칠에 조금 걸쳐 어느 곳인지 보이게, 지시선 라벨은 칠 밖에. 다른 라벨·제목과 안 겹치고, 남의 칠은 덜 가리게
function llmPlace(list, hard, busy, W, H) {
  const box = (x, y, v, g) => ({ x0: x - v.w / 2 - g, y0: y - v.h / 2 - g, x1: x + v.w / 2 + g, y1: y + v.h / 2 + g });
  const over = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const sumIn = (pts, r) => { let s = 0; for (const p of pts) if (p[0] > r.x0 && p[0] < r.x1 && p[1] > r.y0 && p[1] < r.y1) s += p[2]; return s; };
  const cuts = (ax, ay, bx, by, r) => { for (let i = 1; i < 12; i++) { const x = ax + (bx - ax) * i / 12, y = ay + (by - ay) * i / 12; if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true; } return false; };
  const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
  const L = list.map((v) => {
    let sx = 0, sy = 0, s = 0; for (const [x, y, w] of v.pts) { sx += x * w; sy += y * w; s += w; }
    const cx = sx / s, cy = sy / s; let a = v.pts[0], d = Infinity; for (const p of v.pts) { const q = Math.hypot(p[0] - cx, p[1] - cy); if (q < d) { d = q; a = p; } }
    const xs = v.pts.map((p) => p[0]), ys = v.pts.map((p) => p[1]);
    return { ...v, area: s, cx, cy, ax: a[0], ay: a[1], b: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, at: null };
  });
  const order = L.map((_, i) => i).sort((i, j) => L[i].area - L[j].area);
  for (let pass = 0; pass < 3; pass++) for (const i of order) {
    const v = L[i], A = v.w * v.h, ex = v.leader ? v.w / 2 + 170 : v.w / 2, ey = v.leader ? v.h / 2 + 150 : v.h / 2, M = 16, step = Math.max(8, Math.min(v.w, v.h) / 5);
    const reach = { x0: v.b.x0 - ex - v.w / 2, y0: v.b.y0 - ey - v.h / 2, x1: v.b.x1 + ex + v.w / 2, y1: v.b.y1 + ey + v.h / 2 };
    const near = L.filter((o) => o !== v).map((o) => o.pts).concat([busy]).flatMap((ps) => ps.filter((p) => p[0] > reach.x0 && p[0] < reach.x1 && p[1] > reach.y0 && p[1] < reach.y1));
    const rest = L.filter((o) => o !== v && o.at), walls = hard.concat(rest.map((o) => box(o.at.x, o.at.y, o, 0)));
    const lim = (x, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, x))), want = Math.min(0.22, 0.45 * v.area / A);
    let best = null;
    for (let y0 = v.b.y0 - ey; y0 <= v.b.y1 + ey; y0 += step) for (let x0 = v.b.x0 - ex; x0 <= v.b.x1 + ex; x0 += step) {
      const x = lim(x0, v.w / 2 + M, W - v.w / 2 - M), y = lim(y0, v.h / 2 + M, H - v.h / 2 - M), r = box(x, y, v, 0), rg = box(x, y, v, 7);
      let c = 0; for (const w of walls) { const o = over(rg, w); if (o) c += 40 + 40 * o / A; }
      if (best && c >= best.c) continue;
      const own = sumIn(v.pts, r), far = Math.hypot(x - v.cx, y - v.cy) / 200;
      c += 5 * sumIn(near, r) / A + (v.leader ? 6 * own / v.area + 1.2 * far : 2.2 * own / v.area + 6 * Math.max(0, want - own / A) / want + 0.5 * far);
      if (v.leader) c += 2.5 * Math.max(0, 1 - Math.hypot(Math.max(r.x0 - v.ax, 0, v.ax - r.x1), Math.max(r.y0 - v.ay, 0, v.ay - r.y1)) / 60);   // 선이 보일 만큼 띄운다
      if (v.leader) for (const w of walls) if (cuts(v.ax, v.ay, x, y, w)) c += 6;
      if (v.leader) for (const o of rest) if (o.leader && cross([v.ax, v.ay], [x, y], [o.ax, o.ay], [o.at.x, o.at.y])) c += 4;
      for (const o of rest) if (o.leader && cuts(o.ax, o.ay, o.at.x, o.at.y, rg)) c += 6;
      if (!best || c < best.c) best = { c, x, y };
    }
    v.at = best;
  }
  return L.map((v) => ({ x: Math.round(v.at.x), y: Math.round(v.at.y), ax: Math.round(v.ax), ay: Math.round(v.ay) }));
}
const llmLabelInfo = (b) => ({ id: b.id, text: b.txt, ...(b.title ? { title: b.title } : {}), x: b.x, y: b.y, color: b.fill });
function llmNeedLabels() { llmNeedScene(); if (isTyphoon()) throw new Error('태풍 지도의 라벨은 아직 앱에서 직접 해야 해요.'); }

// ===================== 명령 =====================
const LLM_READ = new Set(['get_status', 'view_screen', 'load_bulletin', 'load_forecast', 'find_regions']);   // 작업을 안 바꾸는 것
const LLM_CMDS = {
  get_status: () => llmStatus(),

  async view_screen(a) {
    llmNeedScene();
    const w = Math.max(480, Math.min(1920, Math.round(+a.width) || 1280)), b = await previewPng(w);
    return { image: new Uint8Array(await b.arrayBuffer()), text: `${cardLabelOf(S.style)} · ${RES[S.res].label} 화면(가로 ${w})` };
  },

  async set_scene(a) {
    if (a.map && !MAP.styles[a.map]) throw new Error('모르는 지도예요: ' + a.map);
    if (a.cg && !LLM_CG[a.cg]) throw new Error('모르는 CG 종류예요: ' + a.cg);
    if (startScreenOn()) {
      const prev = llmPrevWork();
      if (prev && a.previous_work !== 'resume' && a.previous_work !== 'discard') throw new Error("직전 작업이 남아 있어요. 새로 시작하면 그 작업은 사라져요. 이어서 할지(previous_work: 'resume') 새로 시작할지('discard') 사용자에게 물어보고 다시 부르세요.");
      if (prev && a.previous_work === 'resume') {
        $('#startResume').click();
        for (let i = 0; i < 40 && startScreenOn(); i++) await llmWait(100);
        if (startScreenOn()) throw new Error('직전 작업을 열지 못했어요. 사용자에게 앱에서 직접 열어 달라고 하세요.');
        if (!a.map && !a.cg) return llmStatus();
      } else if (!a.map || !a.cg) throw new Error('새로 시작하려면 cg 와 map 을 모두 주세요.');
    } else if (!a.map && !a.cg) throw new Error('cg 나 map 중 하나는 주세요.');
    pendingRes = a.cg ? LLM_CG[a.cg] : S.res; pendingStyle = a.map || S.style;
    applyCgSetup();
    for (let i = 0; i < 40 && startScreenOn(); i++) await llmWait(100);
    return llmStatus();
  },

  async load_warnings(a) {
    llmNeedScene();
    let at = '';
    if (a.at) {
      const m = /^(\d{4})\D?(\d{2})\D?(\d{2})\D+(\d{1,2})\D?(\d{2})?$/.exec(String(a.at).trim());
      if (!m) throw new Error("at 은 'YYYY-MM-DD HH:MM' 꼴로 주세요.");
      at = m[1] + m[2] + m[3] + m[4].padStart(2, '0') + (m[5] || '00');
      if (at < '200406300000' || at > currentTm()) throw new Error('at 은 2004년 6월 30일부터 지금까지만 됩니다.');
    }
    const moved = llmGoStyle(a.sea === true || (S.style === 'warnsea' && a.sea !== false) ? 'warnsea' : 'warn');
    const ok = await fetchWrn(null, null, { at });
    if (!ok) throw llmCardErr('#wrnResult', ok === null ? '다른 불러오기에 밀렸어요. 다시 부르세요.' : '특보를 불러오지 못했어요.');
    const c = llmCard('#wrnResult') || {};
    return { ...(moved ? { map_changed: moved } : {}), result: c.title, basis: c.meta, notes: c.lines, warnings: llmWarnList() };
  },

  async load_bulletin() {
    llmNeedScene();
    if (!(await fetchBulletin())) throw llmCardErr('#bulResult', '통보문을 불러오지 못했어요.');
    const c = llmCard('#bulResult') || {};
    return { result: c.title, basis: c.meta, notes: c.lines, choices: bulPickList.map((it, n) => ({ n, label: it.label, regions: it.n, text: bulGroupText(it.groups).slice(0, 900) })) };
  },
  async paint_bulletin(a) {
    llmNeedScene();
    const it = bulPickList[a.pick];
    if (!it) throw new Error(bulPickList.length ? `pick 은 0~${bulPickList.length - 1} 이에요.` : '먼저 load_bulletin 으로 목록을 불러오세요.');
    const moved = S.style === 'sgg' || S.style === 'sido' ? '' : llmGoStyle('sgg');
    bulPickFill(a.pick);
    const q = await mapDrop(() => llmQuiet(bulPaintPick), '#bulPaintPick');
    return { painted: it.label, ...(moved ? { map_changed: moved } : {}), result: llmText('#bulInfo'), ...(q.said.length ? { messages: q.said } : {}), texts: llmTexts() };
  },

  async load_forecast(a) {
    llmNeedScene();
    if (!GF_KINDS[a.kind]) throw new Error('모르는 kind 예요: ' + a.kind);
    if (a.refresh || !(taFc || gfFc) || Date.now() - _llm.fcAt > LLM_FRESH_MS) {
      if (!(await fetchTemp())) throw llmCardErr('#taResult', '예보를 불러오지 못했어요.');
      _llm.fcAt = Date.now();
    }
    gfSetKind(a.kind);
    const list = a.kind === 'tm' ? taPickList : gfPickList, c = llmCard('#taResult') || { lines: [] };
    _llm.fc = { kind: a.kind, keys: list.map(llmPickKey) };
    if (!list.length) throw new Error(`${GF_KINDS[a.kind].name} — 고를 수 있는 때가 없어요. ${[c.title, ...c.lines].filter(Boolean).join(' / ')}`);
    return { kind: a.kind, name: GF_KINDS[a.kind].name, result: c.title, basis: c.meta, choices: list.map((it, n) => ({ n, label: it.label, ...(it.meta ? { detail: it.meta } : {}) })) };
  },
  async paint_forecast(a) {
    llmNeedScene();
    if (!GF_KINDS[a.kind]) throw new Error('모르는 kind 예요: ' + a.kind);
    const fc = _llm.fc, list = () => (a.kind === 'tm' ? taPickList : gfPickList);
    if (!fc || fc.kind !== a.kind || !(taFc || gfFc)) throw new Error(`먼저 load_forecast {"kind":"${a.kind}"} 로 목록을 불러오세요.`);
    if (!(a.pick in fc.keys)) throw new Error(`pick 은 0~${fc.keys.length - 1} 이에요.`);
    if (gfKind !== a.kind) gfSetKind(a.kind);
    const i = list().findIndex((it) => llmPickKey(it) === fc.keys[a.pick]);   // 그새 시각이 지나 목록이 바뀌었어도 고른 그것
    if (i < 0) throw new Error('목록이 바뀌었어요. load_forecast 로 다시 불러오세요.');
    const label = list()[i].label;
    if (a.kind === 'tm') taPick(i); else gfPick(i);
    if (!(await taPaintGo())) throw new Error(llmText('#taInfo') || '칠하지 못했어요.');
    return { painted: label, result: llmText('#taInfo'), texts: llmTexts() };
  },

  async load_air(a) {
    llmNeedScene();
    const K = LLM_AIR[a.kind]; if (!K) throw new Error('모르는 kind 예요: ' + a.kind);
    const info = () => dataInfo(K.st);
    const same = () => { const i = info(); return !!(i && i.at) && S.style === K.st && (K.st === 'life' ? i.idx === (a.kind === 'uv' ? 'uv' : 'air') : K.st === 'dust' ? i.item === a.kind : i.code === a.kind.slice(3).toUpperCase()); };
    let moved = '';
    if (a.pick == null || !same()) {
      moved = llmGoStyle(K.st);
      K.set(); syncDataPanels();
      const ok = await (K.st === 'life' ? fetchLife() : K.st === 'dust' ? fetchDust() : fetchDustFcst());
      if (!ok) throw llmCardErr(LLM_AIR_CARD[K.st], '불러오지 못했어요.');
    }
    const slots = K.st === 'life' ? lifeSlots(info().base, Object.values(info().vals)).map((s) => ({ v: s.i, label: s.label }))
      : K.st === 'dustFcst' ? dfcDays(info(), info().issue).map((d) => ({ v: d, label: dfcDayLabel(dfcRefDay(info()), d) })) : [];
    if (a.pick != null) {
      if (!slots[a.pick]) throw new Error(slots.length ? `pick 은 0~${slots.length - 1} 이에요.` : '이 자료는 고를 때가 없어요.');
      if (K.st === 'life') lifeSetSlot(slots[a.pick].v); else dfcSetPick(null, slots[a.pick].v);
    }
    if (a.labels != null && !!info().labels !== (a.labels === true)) dataSetLabels(K.st, a.labels === true);   // 앱의 '수치 라벨' 스위치와 같은 일
    const c = llmCard(LLM_AIR_CARD[K.st]) || {};
    return { ...(moved ? { map_changed: moved } : {}), result: c.title, basis: c.meta, notes: c.lines, number_labels: S.labels.filter((b) => b.data === K.st && !b.off).length, ...(slots.length ? { choices: slots.map((s, n) => ({ n, label: s.label })) } : {}), texts: llmTexts() };
  },

  find_regions(a) {
    llmNeedScene();
    if (isTyphoon()) throw new Error('태풍 지도에는 칠하는 지역이 없어요.');
    const zones = [...new Map(llmZones().map((z) => [z.id, z])).values()], mtns = regionSearchMtnEntries(), q = String(a.query || '').trim();
    if (!q) {
      const by = new Map(); for (const z of zones) { const k = z.sea ? '바다' : z.gu || z.sido || z.zone; by.set(k, (by.get(k) || 0) + 1); }
      return { map: cardLabelOf(S.style), total: zones.length, groups: [...by].map(([name, count]) => (count > 1 ? `${name}(${count})` : name)) };
    }
    const r = llmResolve(q, zones, mtns), n = llmStem(q);
    const hit = zones.filter((z) => (r.ids || []).includes(z.id) || llmNorm(llmZoneName(z)).includes(n)).slice(0, 80).map((z) => ({ id: z.id, name: llmZoneName(z) }));
    return { query: q, ...(r.ids ? { paints: r.name, count: r.ids.length } : {}), matches: hit.concat(mtns.filter((e) => llmNorm(e.name).includes(n)).map((e) => ({ id: e.ids[0], name: e.name }))) };
  },
  paint_regions(a) {
    llmNeedScene();
    if (isTyphoon()) throw new Error('태풍 지도에는 칠하는 지역이 없어요.');
    const zones = llmZones(), mtns = regionSearchMtnEntries(), sea = new Set(zones.filter((z) => z.sea).map((z) => z.id)), jobs = [], bad = [], done = [];
    for (const it of Array.isArray(a.items) ? a.items : []) {
      const erase = it.erase === true, col = erase ? null : llmColor(it.color);
      if (!erase && !col) throw new Error(`색을 알 수 없어요: ${it.color == null ? '(없음)' : it.color} — '#RRGGBB' 나 색 이름으로 주세요. 아무것도 칠하지 않았어요.`);
      for (const q of it.regions || []) {
        const r = llmResolve(q, zones, mtns);
        if (r.ids) { jobs.push({ ids: r.ids, col, erase }); done.push({ asked: q, painted: r.name, count: r.ids.length, ...(erase ? { erased: true } : { color: col }) }); }
        else bad.push(r.many ? { asked: q, why: '여러 곳이에요 — 하나를 골라 다시', candidates: r.many } : { asked: q, why: '이 지도에 없는 이름이에요 — find_regions 로 찾아보세요' });
      }
    }
    if (!jobs.length) throw new Error('칠하지 않았어요. ' + JSON.stringify(bad));
    pushUndo();
    if (a.hide_grid === true && taGridShown()) S.taGrid.off = 1;
    const keep = activeColor;
    try {
      for (const j of jobs) {
        if (!j.erase) activeColor = j.col;
        for (const id of j.ids) {
          if (String(id).startsWith('mtn:')) { regionSearchPaintMtns([id], j.erase); continue; }
          if (sea.has(id)) { if (j.erase) delete S.seaFills[id]; else S.seaFills[id] = j.col; continue; }
          const z = zoneEls.get(id); if (z && z[0]) paint(z[0].el, j.erase);
        }
      }
    } finally { activeColor = keep; }
    renderFills(); if (sea.size) renderSea(); renderLegend(); refreshPanel();
    return { done, ...(bad.length ? { not_painted: bad } : {}), ...(taGridShown() ? { warning: '5km 격자 그림이 칠 위에 덮여 있어 안 보일 수 있어요. 격자를 숨기려면 hide_grid: true 로 다시 부르세요.' } : {}) };
  },

  label_regions(a) {
    llmNeedLabels();
    const F = fills(), zones = llmZones().filter((z) => !z.sea), zoneOf = new Map(zones.map((z) => [z.id, z])), skip = []; let list = [];
    if (Array.isArray(a.items) && a.items.length) {
      for (const it of a.items) {
        const r = llmResolve(it.region, zones, []), on = (r.ids || []).filter((id) => F[id]);
        if (!r.ids) { skip.push(r.many ? { asked: it.region, why: '여러 곳이에요 — 하나를 골라 다시', candidates: r.many } : { asked: it.region, why: '이 지도에 없는 이름이에요 — find_regions 로 찾아보세요' }); continue; }
        if (!on.length) { skip.push({ asked: it.region, why: '칠하지 않은 곳이에요 — paint_regions 로 먼저 칠하세요' }); continue; }
        const nm = r.ids.length === 1 ? zoneOf.get(r.ids[0]).zone : / 전체$/.test(r.name) ? r.name.replace(/ 전체$/, '') : String(it.region).trim();
        list.push({ name: nm, ids: on, color: llmMainColor(on, F).color, text: it.text == null || it.text === '' ? '' : String(it.text) });
      }
    } else list = llmLabelGroups(zones, F);
    if (!list.length) throw new Error(skip.length ? '라벨을 달지 않았어요. ' + JSON.stringify(skip) : '칠한 지역이 없어요. paint_regions 로 먼저 칠하세요.');
    if (list.length > 40) throw new Error(`칠한 곳이 ${list.length}군데라 라벨이 너무 많아요(40개까지). items 로 라벨을 달 지역만 골라 주세요. 예: ${llmCut(list.map((g) => g.name), 12).join(', ')}`);
    pushUndo();
    const size = a.size == null ? (list.length <= 12 ? 40 : list.length <= 25 ? 32 : 26) : Math.max(12, Math.min(120, Math.round(+a.size) || 40)), kept = [], added = [];
    for (const g of list) {
      // 지역 이름은 라벨의 글(내용을 따로 주면 윗줄 이름 + 아랫줄 내용). 같은 이름 라벨이 있으면 새로 만들지 않고 색·내용만 맞춘다
      const old = S.labels.find((b) => !b.off && [b.title, b.txt].some((t) => String(t || '').trim() === g.name));
      const look = { fill: g.color, txtCol: llmInk(g.color), ...(g.text ? { title: g.name, txt: g.text } : {}) };
      if (old) { if (g.text && old.txt !== g.text) delete old.runs; Object.assign(old, look, a.size == null ? {} : { size }); kept.push(old); continue; }
      const b = newLabel({ txt: g.name, size, x: 960, y: 540, ...look }); S.labels.push(b); added.push({ b, g });
    }
    renderLabels();
    if (added.length) {
      const isNew = new Set(added.map((v) => v.b.id)), hard = [];
      for (const t of S.texts || []) if (!t.off && String(t.txt || '').trim()) { const r = itemRect('text', t.id); if (r) hard.push(r); }
      for (const b of S.labels) if (!b.off && !isNew.has(b.id)) { const r = itemRect('label', b.id); if (r) hard.push(r); }
      const lg = svg.querySelector('#L_legend g[data-kind="legend"]'); if (lg) { const r = zoneRectRoot(lg); if (r.x1 > r.x0) hard.push(r); }
      const items = added.map(({ b, g }) => {
        const r = itemRect('label', b.id), pts = llmZonePts(g.ids), w = r.x1 - r.x0, h = r.y1 - r.y0, area = pts.reduce((s, p) => s + p[2], 0);
        return { pts: pts.length ? pts : [[960, 540, 1]], w, h, leader: a.leader == null ? area < w * h * 0.5 : a.leader === true };   // 라벨보다 훨씬 작은 구역(동)은 지시선으로
      });
      const mine = new Set(added.flatMap((v) => v.g.ids)), busy = llmZonePts(Object.keys(F).filter((id) => F[id] && zoneOf.has(id) && !mine.has(id)));
      llmPlace(items, hard, busy, 1920, 1080).forEach((p, i) => { const { b } = added[i]; b.x = p.x; b.y = p.y; if (items[i].leader) { b.style = 'leader'; b.ax = p.ax; b.ay = p.ay; } });
      renderLabels();
    }
    refreshPanel(); renderSel();
    return { added: added.map((v) => llmLabelInfo(v.b)), ...(kept.length ? { already: kept.map(llmLabelInfo) } : {}), ...(skip.length ? { not_labeled: skip } : {}), next: 'view_screen 으로 보고, 가리거나 어색한 라벨은 edit_labels 로 옮기세요.' };
  },
  edit_labels(a) {
    llmNeedLabels();
    const jobs = [], have = () => JSON.stringify(llmCut(S.labels.filter((b) => !b.off).map((b) => `${b.id}=${b.title ? b.title + ' ' : ''}${b.txt}`), 40));
    for (const it of Array.isArray(a.items) ? a.items : []) {
      const q = String(it.label == null ? '' : it.label).trim(), byId = S.labels.find((b) => b.id === q), hit = byId ? [byId] : S.labels.filter((b) => !b.off && q && [b.title, b.txt].some((t) => String(t || '').trim() === q));
      if (hit.length !== 1) throw new Error(`${hit.length ? '같은 글자의 라벨이 여러 개예요 — id 로 주세요' : '없는 라벨이에요'}: ${q}. 지금 라벨: ${have()}. 아무것도 바꾸지 않았어요.`);
      const c = {};
      for (const [k, to] of [['color', 'fill'], ['text_color', 'txtCol']]) if (it[k] != null) { c[to] = llmColor(it[k]); if (!c[to]) throw new Error(`색을 알 수 없어요: ${it[k]}. 아무것도 바꾸지 않았어요.`); }
      if (c.fill && !c.txtCol) c.txtCol = llmInk(c.fill);
      if (it.text != null) c.txt = String(it.text); if (it.title != null) c.title = String(it.title);
      if (it.size != null) c.size = Math.max(12, Math.min(120, Math.round(+it.size) || 40));
      for (const [k, m] of [['x', 1920], ['y', 1080]]) if (it[k] != null && Number.isFinite(+it[k])) c[k] = Math.max(0, Math.min(m, Math.round(+it[k])));
      if (it.remove !== true && !Object.keys(c).length) throw new Error('바꿀 것을 하나는 주세요(text, title, x, y, color, text_color, size, remove): ' + q);
      jobs.push([hit[0], c, it.remove === true]);
    }
    if (!jobs.length) throw new Error('고칠 라벨을 주세요. 지금 라벨: ' + have());
    pushUndo();
    const gone = new Set();
    for (const [b, c, rm] of jobs) { if (rm) { gone.add(b.id); continue; } if (c.txt != null && c.txt !== b.txt) delete b.runs; Object.assign(b, c); }
    if (gone.size) { S.labels = S.labels.filter((b) => !gone.has(b.id)); sel = sel.filter((s) => s.kind !== 'label' || !gone.has(s.id)); }
    renderLabels(); refreshPanel(); renderSel();
    return { changed: jobs.length - gone.size, ...(gone.size ? { removed: gone.size } : {}), labels: S.labels.filter((b) => !b.off).slice(0, 40).map(llmLabelInfo) };
  },

  set_texts(a) {
    llmNeedScene();
    const now = () => llmTexts().map((t) => `${t.id}="${t.text}"`).join(', '), jobs = [];
    for (const [k, nm] of [['date', '날짜'], ['title', '제목'], ['unit', '단위']]) {
      if (a[k] == null) continue;
      const t = llmTextOf(k); if (!t) throw new Error(`${nm} 줄을 못 찾았어요. texts 에 id 로 주세요. 지금 글자: ${now()}`);
      jobs.push([t, String(a[k]), k]);
    }
    for (const x of Array.isArray(a.texts) ? a.texts : []) {
      const t = (S.texts || []).find((y) => y.id === x.id); if (!t) throw new Error(`없는 글자 id 예요: ${x.id}. 지금 글자: ${now()}`);
      jobs.push([t, String(x.text), '']);
    }
    if (!jobs.length) throw new Error('바꿀 글자를 하나는 주세요(date, title, unit, texts).');
    const go = jobs.filter(([t, v]) => String(t.txt || '') !== v);
    if (go.length) {
      pushUndo();
      for (const [t, v, k] of go) { t.txt = v; delete t.runs; if (!v && k === 'unit') t.autoBlank = 1; else delete t.autoBlank; }
      renderTexts(); refreshPanel();
    }
    return { changed: go.length, texts: llmTexts() };
  },

  undo: (a) => llmHistory(undo, () => undoStack.length, a.steps, 'undone'),
  redo: (a) => llmHistory(redo, () => redoStack.length, a.steps, 'redone'),

  async save_image(a) {
    llmNeedScene();
    const key = a.layer || 'full', t = EXPORT_TARGETS.find((x) => x.key === key);
    if (!t || key === 'labels') throw new Error('모르는 layer 예요: ' + key);
    const why = exportWhyNot(key); if (why) throw new Error(`${t.name} — ${why}`);
    const blob = await withStaticFrame(() => exportBake(key)), title = llmTextOf('title');
    const name = a.name || `${(title && title.txt) || cardLabelOf(S.style)}${key === 'full' ? '' : ' ' + t.name}`;
    const r = await llmDesk().llmSaveImage(safeFileName(name), new Uint8Array(await blob.arrayBuffer()));
    if (!r || !r.ok) throw new Error('이미지를 저장하지 못했어요: ' + ((r && (r.detail || r.err)) || ''));
    status('AI가 이미지로 저장했어요 — ' + r.path, true, 'ok');
    return { saved: r.path, layer: t.name, size: RES[S.res].size.join('x') };
  },
};

// 명령 하나 실행 → { ok, text, image? }. 작업을 바꾸는 명령은 되돌리기 한 칸으로 묶는다
async function llmRun(name, args) {
  const f = Object.prototype.hasOwnProperty.call(LLM_CMDS, name) ? LLM_CMDS[name] : null;
  if (!f) return { ok: false, text: '모르는 명령이에요: ' + name };
  if (_llm.running) return { ok: false, text: `앞 명령(${_llm.running})을 아직 하는 중이에요. 잠시 뒤 다시 부르세요.` };
  const edit = !LLM_READ.has(name);
  if (name !== 'get_status' && closeBusyWhat()) return { ok: false, text: '앱이 영상·이미지 추출이나 AE 보내기를 하는 중이에요. 끝난 뒤 다시 부르세요.' };
  if (edit && (painting || brushStroke)) return { ok: false, text: '사용자가 지금 지도에 그리는 중이에요. 잠시 뒤 다시 부르세요.' };
  _llm.running = name;
  const n0 = undoStack.length, top0 = undoStack[n0 - 1];
  try {
    if (edit && !startScreenOn() && (animPlaying || animT != null)) { animStop(); animOff(); }
    const r = await f(args || {});
    return r && r.image ? { ok: true, text: r.text, image: r.image } : { ok: true, text: JSON.stringify(r) };
  } catch (e) {
    return { ok: false, text: (e && e.message) || '앱에서 문제가 생겼어요.' };
  } finally {
    // 지도 바꾸기 + 칠하기처럼 두 칸이 쌓였으면 첫 칸(명령 전 모습)만 남긴다. 앞 기록이 사라졌으면(그새 사용자가 되돌림) 그대로 둔다
    const i0 = top0 ? undoStack.lastIndexOf(top0) : -1;
    if (edit && name !== 'undo' && name !== 'redo' && (!top0 || i0 >= 0) && undoStack.length - 1 - i0 > 1) { undoStack.length = i0 + 2; updateUndoBtns(); }
    _llm.running = '';
  }
}

// ===================== 설정(렌치) 메뉴 'AI 연결' =====================
const llmEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 묶음 안(순수 함수) — s = 메인의 상태(desktop/llm-link.js state), note = 방금 누른 것의 결과 한 줄
function llmMenuHTML(s, note) {
  s = s || {};
  const pill = !s.on ? ['꺼짐', 'muted'] : s.busy ? ['작업 중', 'new'] : !s.registered ? ['연결 전', 'warn'] : ['켜짐', 'ok'];
  let h = '<div class="updNow">'
    + `<label class="swtch llmSw"><span>Codex가 이 앱을 쓰게 하기</span><em class="updPill" data-tone="${pill[1]}">${llmEsc(pill[0])}</em><input type="checkbox" id="llmOn"${s.on ? ' checked' : ''}></label>`
    + '<p class="hint updNote">켜 둔 동안만 Codex가 자료를 불러와 칠하고, 글자를 바꾸고, 이미지로 저장해요. 한 일은 되돌리기로 돌아가고, 파일을 지우거나 덮어쓰지 않아요.</p>';
  if (s.on) {
    h += '<div class="updNewBox">';
    if (!s.codex) h += '<p class="updEmpty">이 PC에 Codex가 없어요. Codex를 설치하고 한 번 켠 뒤 다시 열어 주세요.</p>';
    else if (s.registered) h += '<p class="updEmpty">Codex에 연결돼 있어요. Codex에게 ‘날씨 CG에서 오늘 특보 칠해줘’처럼 말하면 돼요.</p><div class="llmReg"><button type="button" class="updCheck" data-llm-act="off">연결 풀기</button></div>';
    else h += `<p class="updEmpty">${s.other ? '다른 자리의 날씨 CG에 연결돼 있어요. 이 앱으로 바꿀까요?' : '이 PC에서 한 번만 하면 돼요. Codex 설정 파일에 이 앱을 적어 두고, 고치기 전 사본도 남겨요.'}</p>`
      + `<div class="btns"><button type="button" class="pri" data-llm-act="on">${s.other ? '이 앱으로 바꾸기' : 'Codex에 연결하기'}</button></div>`;
    if (s.last && s.last.at) { const d = new Date(s.last.at), p = (n) => String(n).padStart(2, '0'); h += `<p class="updEmpty llmLast">마지막으로 한 일 — ${llmEsc(s.last.title)} · ${p(d.getHours())}:${p(d.getMinutes())}</p>`; }
    h += '</div>';
  }
  if (note) h += `<p class="hint updNote llmNote">${llmEsc(note)}</p>`;
  return h + '</div>';
}
function llmMenuRender() { const b = $('#llmBox'); if (b) b.innerHTML = llmMenuHTML(_llm.state, _llm.note); }
const LLM_REG_ERR = {
  'no-codex': '이 PC에 Codex가 없어요.', 'no-bridge': '연결 프로그램이 없어요. 앱을 다시 설치해 주세요.', inline: 'Codex 설정 파일이 특별한 꼴이라 자동으로 못 적어요. 담당자에게 알려 주세요.',
  unsafe: 'Codex 설정 파일을 안전하게 고칠 수 없어 그대로 뒀어요. 담당자에게 알려 주세요.', write: 'Codex 설정 파일에 쓰지 못했어요. Codex를 끄고 다시 눌러 주세요.',
};
async function llmMenuAct(act) {
  const d = llmDesk(); if (!d) return;
  let r = null; try { r = await d.llmCodex(act === 'on'); } catch (e) { r = null; }
  _llm.note = r && r.ok ? (act === 'on' ? 'Codex에 연결했어요. Codex를 완전히 껐다 켠 뒤부터 돼요.' : 'Codex 연결을 풀었어요.') : LLM_REG_ERR[r && r.err] || '하지 못했어요. 다시 눌러 주세요.';
  try { _llm.state = await d.llmState(); } catch (e) { /* 그대로 */ }
  llmMenuRender();
}
async function llmMenuToggle(want) {
  const d = llmDesk(); if (!d) return;
  let s = null; try { s = await d.llmSet(want); } catch (e) { s = null; }
  if (s) _llm.state = s;
  _llm.note = want && !(s && s.on) ? '켜지 못했어요. 앱을 껐다 켠 뒤 다시 해 주세요.' : '';
  llmMenuRender();
}
// 부팅 배선(js/boot.js) — 데스크톱만. 메인이 건넨 명령을 돌리고 답한다
function llmWire() {
  const d = llmDesk(), g = $('#cfgLlmGroup'), box = $('#llmBox');
  if (g) g.hidden = !d;
  if (!d) return;
  if (box) {
    box.onchange = (e) => { if (e.target && e.target.id === 'llmOn') llmMenuToggle(e.target.checked); };
    box.onclick = (e) => { const b = e.target.closest('[data-llm-act]'); if (b && !b.disabled) { b.disabled = true; llmMenuAct(b.dataset.llmAct); } };
  }
  d.onLlmState((s) => { if (s) { _llm.state = s; llmMenuRender(); } });
  d.onLlmCall(async (q) => { if (q) d.llmReply(q.id, await llmRun(String(q.name || ''), q.args)); });
  d.llmState().then((s) => { _llm.state = s; llmMenuRender(); }, () => {});
  llmMenuRender();
}
