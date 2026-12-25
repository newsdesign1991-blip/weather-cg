/* [모듈] js/llm-link.js — AI 연결(Codex — 데스크톱): AI가 부른 명령을 앱 기능으로 실행(LLM_CMDS·llmRun — 태풍·확대·숫자 라벨 등 둘째 묶음은 js/llm-map.js), 지역 이름 찾기(llmResolve), 설정 메뉴 'AI 연결' 묶음(llmMenuHTML·llmWire) */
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
const _llm = { running: '', fcAt: 0, fc: null, state: null, note: '', fresh: false, start: null };   // fresh = 이번에 막 등록함(Codex 를 껐다 켜야 보인다), start = 떠 있는 'Codex로 시작' 창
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
  // '옅은 빨강'·'연파랑'·'진한 초록' — 흰색·검은색을 섞는다
  const m = /^(아주|매우)?(옅은|엷은|연한|밝은|흐린|연|진한|짙은|어두운|진)(.+)$/.exec(k), b = m && (LLM_COLORS[m[3]] || LLM_COLORS[LLM_COLOR_AS[m[3]]]);
  if (b) { const dark = /^(진|짙|어)/.test(m[2]), p = (dark ? 0.35 : 0.5) + (m[1] ? 0.2 : 0); return '#' + [1, 3, 5].map((i) => Math.round(parseInt(b.slice(i, i + 2), 16) * (1 - p) + (dark ? 0 : 255) * p).toString(16).padStart(2, '0')).join('').toUpperCase(); }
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
  const all = (S.texts || []).filter(Boolean), find = (list) => list.find((t) => llmTextRole(t) === role) || list.find((t) => t.id === { date: 't1', title: 't2', unit: 't3' }[role] && !llmTextRole(t));
  return find(all.filter((t) => !t.off)) || find(all) || null;   // 눈을 꺼 둔 줄(태풍 지도의 제목)은 마지막에
}
// 확인창(alert·confirm)이 앱을 멈추지 않게 — 동기 함수 하나 도는 동안만. 나온 글은 모아서 AI 에게
function llmQuiet(fn) {
  const a = window.alert, c = window.confirm, said = [];
  window.alert = (m) => { said.push(String(m)); };
  window.confirm = (m) => { said.push(String(m).split('\n')[0] + ' → 예로 답함'); return true; };
  try { return { r: fn(), said }; } finally { window.alert = a; window.confirm = c; }
}
const llmPrevWork = () => { const rb = $('#startResume'); return !!rb && rb.style.display !== 'none'; };   // 시작 화면의 '직전 작업 이어보기'가 있는가
const llmTexts = () => (S.texts || []).filter(Boolean).map((t) => ({ id: t.id, text: t.txt, ...(t.off ? { hidden: true } : {}), ...(llmTextRole(t) ? { role: llmTextRole(t) } : {}) }));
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
  const an = llmAnimInfo(); if (an) out.animation = an;
  if (isTyphoon()) out.typhoon = llmTypInfoNow();
  if (taGridShown()) out.grid = `5km 격자 그림이 칠 위에 보이는 중(${(GF_KINDS[taGridKind(S.taGrid)] || {}).name || ''})`;
  if ((S.style === 'warn' || S.style === 'warnsea') && wrnRows.length) out.warnings = llmWarnList();
  return out;
}
// 들어온 특보 — 종류·단계마다 지역(shown = 지도에 켜 둠)
function llmWarnList() {
  const by = new Map(), here = new Set([...MAP.styles.warn.zones, ...(MAP.sea || [])].map((z) => z.id));
  for (const r of wrnRows) {
    const k = `${r.wrn} ${r.lvl}`; if (!by.has(k)) by.set(k, { shown: !(S.wrnOff || {})[wrnKeyOf(r)], names: new Set(), off: new Set() });
    by.get(k).names.add(r.ko || r.id); if (!here.has(r.id)) by.get(k).off.add(r.ko || r.id);
  }
  return [...by].map(([name, v]) => ({ name, shown: v.shown, count: v.names.size, regions: llmCut([...v.names], 15), ...(v.off.size ? { not_on_map: [...v.off] } : {}) }));
}
// 이미 발표됐지만 아직 발효 전인 특보(예: 오늘 밤 9시 발효) — '지금'으로 부르면 지도에 안 나오니 AI 에게 따로 알린다. 못 받으면 조용히 뺀다
async function llmWrnSoon() {
  try {
    const r = await fetch(WNS_HELPER + '/api/kma?u=' + encodeURIComponent(apiUrl('wrnNow', { TM: '' }).replace('fe=e', 'fe=f')), { signal: AbortSignal.timeout(8000) });   // fe=f = 발표 기준(발효 전 것까지)
    if (!r.ok) return [];
    const now = currentTm(), by = new Map();
    for (const x of parseWrn(await r.text())) {
      if (!(x.tmef > now) || !/[가-힣]/.test(x.wrn) || wrnCommandKind(x.cmd) === 'release') continue;
      const pre = isPre(x.lvl), t = wrnTmText(x.tmef).replace(/\./g, '-'), from = pre ? t.slice(0, 10) : t, k = `${x.wrn} ${x.lvl}|${from}`;   // 예비특보의 시각은 '밤·새벽' 같은 시간대 표시라 날짜만
      if (!by.has(k)) by.set(k, { name: `${x.wrn} ${x.lvl}`, from, names: new Set() }); by.get(k).names.add(x.ko || x.id);
    }
    return [...by.values()].sort((a, b) => a.from.localeCompare(b.from)).map((v) => ({ name: v.name, from: v.from, count: v.names.size, regions: llmCut([...v.names], 8) }));
  } catch (e) { return []; }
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
const llmLabelInfo = (b) => ({ id: b.id, text: b.txt, ...(b.title ? { title: b.title } : {}), x: b.x, y: b.y, color: b.fill });
function llmNeedLabels() { llmNeedScene(); if (isTyphoon()) throw new Error('태풍 지도에는 칠하는 지역이 없어요. 날짜 라벨·지명은 edit_typhoon 으로 다세요.'); }

// ===================== 명령 =====================
const LLM_READ = new Set(['get_status', 'view_screen', 'load_bulletin', 'load_forecast', 'find_regions']);   // 작업을 안 바꾸는 것
const LLM_CMDS = {
  get_status: () => llmStatus(),

  async view_screen(a) {
    llmNeedScene();
    const w = Math.max(480, Math.min(1920, Math.round(+a.width) || 1280)), at = Array.isArray(a.times) && a.times.length ? await llmAnimFrames(a.times, w) : null, b = at ? at.blob : await previewPng(w);
    return { image: new Uint8Array(await b.arrayBuffer()), text: `${cardLabelOf(S.style)} · ${RES[S.res].label} ` + (at ? at.text : `화면(가로 ${w})` + (animT == null ? '' : ` — 타임라인 ${llmSec(animT)}초 장면`)) };
  },

  async set_scene(a) {
    const going = !startScreenOn();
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
    const left = going && !isTyphoon() ? labelList().filter((b) => !b.off).length : 0;
    return { ...llmStatus(), ...(left ? { note: `하던 작업을 이어서 하는 중이라 앞서 단 라벨 ${left}개가 남아 있어요. 새 그림에 안 맞으면 edit_labels 로 지우거나 다시 다세요.` } : {}) };
  },

  async load_warnings(a) {
    llmNeedScene();
    let at = '';
    if (a.at) {
      const m = /^(\d{4})\D?(\d{2})\D?(\d{2})\D+(\d{1,2})\D?(\d{2})?$/.exec(String(a.at).trim());
      if (!m) throw new Error("at 은 'YYYY-MM-DD HH:MM' 꼴로 주세요.");
      at = m[1] + m[2] + m[3] + m[4].padStart(2, '0') + (m[5] || '00');
      if (at < '200406300000' || !(tmToDate(at) - Date.now() < 3 * 864e5)) throw new Error('at 은 2004년 6월 30일부터 사흘 뒤까지만 됩니다.');
    }
    const moved = llmGoStyle(a.sea === true || (S.style === 'warnsea' && a.sea !== false) ? 'warnsea' : 'warn');
    const later = at > currentTm(), soonP = at ? null : llmWrnSoon(), ok = await fetchWrn(null, null, { at });
    if (!ok) throw llmCardErr('#wrnResult', ok === null ? '다른 불러오기에 밀렸어요. 다시 부르세요.' : '특보를 불러오지 못했어요.');
    const c = llmCard('#wrnResult') || {};
    const soon = soonP ? await soonP : [];
    return { ...(moved ? { map_changed: moved } : {}), result: c.title, basis: c.meta, notes: c.lines, warnings: llmWarnList(),
      ...(later ? { note: '아직 오지 않은 시각이라, 지금까지 발표된 특보로 본 그때의 발효 예정 현황이에요. 새 발표가 나오면 달라질 수 있어요.' } : {}),
      ...(soon.length ? { upcoming: soon, upcoming_note: '이미 발표됐지만 아직 발효 전이라 지도에 안 칠한 특보예요. 의뢰가 이 특보를 말하면 at 에 그 시각(from)을 주고 다시 부르세요.' } : {}) };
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
    renderFills(); if (sea.size) renderSea(); renderLegend(); llmAnimNew(); refreshPanel();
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
      const mine = new Set(added.flatMap((v) => v.g.ids));
      labelAutoPlace(added.map(({ b, g }) => ({ b, ids: g.ids, leader: a.leader })), Object.keys(F).filter((id) => F[id] && zoneOf.has(id) && !mine.has(id)));
      renderLabels();
    }
    llmAnimNew(); refreshPanel(); renderSel();
    return { added: added.map((v) => llmLabelInfo(v.b)), ...(kept.length ? { already: kept.map(llmLabelInfo) } : {}), ...(skip.length ? { not_labeled: skip } : {}), next: 'view_screen 으로 보고, 가리거나 어색한 라벨은 edit_labels 로 옮기세요.' };
  },
  edit_labels(a) {
    llmNeedScene(); if (isTyphoonCompare()) throw new Error('태풍 비교 지도의 날짜 라벨은 edit_typhoon 의 labels 로 바꾸세요.');
    const L = labelList(), jobs = [], have = () => JSON.stringify(llmCut(L.filter((b) => !b.off).map((b) => `${b.id}=${b.title ? b.title + ' ' : ''}${b.txt}`), 40));
    for (const it of Array.isArray(a.items) ? a.items : []) {
      const q = String(it.label == null ? '' : it.label).trim(), byId = L.find((b) => b.id === q), hit = byId ? [byId] : L.filter((b) => !b.off && q && [b.title, b.txt].some((t) => String(t || '').trim() === q));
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
    if (gone.size) { setLabelList(labelList().filter((b) => !gone.has(b.id))); sel = sel.filter((s) => s.kind !== 'label' || !gone.has(s.id)); }
    renderLabels(); refreshPanel(); renderSel();
    return { changed: jobs.length - gone.size, ...(gone.size ? { removed: gone.size } : {}), labels: labelList().filter((b) => !b.off).slice(0, 40).map(llmLabelInfo) };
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
    const go = jobs.filter(([t, v]) => String(t.txt || '') !== v || (t.off && v));   // 숨겨 둔 줄은 글을 주면 보이게
    if (go.length) {
      pushUndo();
      for (const [t, v, k] of go) { t.txt = v; delete t.runs; if (v) delete t.off; if (!v && k === 'unit') t.autoBlank = 1; else delete t.autoBlank; }
      renderTexts(); titleUnitAside(); refreshPanel();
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
// 처음 쓰는 사람이 Codex 첫 대화에 붙여 넣는 글(12-24 사용자 — '첫 대화에 어디에 접근해야하고 어떻게 해야하는지') — 어디를 쓰나·먼저 할 일·안 될 때·일할 때·예시
const LLM_FIRST = `날씨 CG 앱을 Codex에게 말로 시켜서 쓰려고 해. 이 대화에서는 아래대로 도와줘.

[어디에 접근하나]
- MCP 서버 'weathercg'(날씨 CG)의 도구만 써. 지금 이 PC에 켜져 있는 날씨 CG 앱 화면을 바로 바꾸는 도구야.
- 앱 파일, 소스 코드, Codex 설정 파일은 찾거나 고치지 마. 터미널 명령도 쓸 필요 없어.

[먼저 할 일]
1. get_status로 앱에 연결됐는지 확인해.
2. 연결됐으면 연결됐다고 알려 주고, 지금 앱에 무엇이 떠 있는지 한 줄로 말해 줘. 이때 화면은 바꾸지 마.
3. 아래 예시를 보여 주고 무엇을 만들지 물어봐 줘.

[안 될 때 — 나에게 이렇게 알려 줘]
- weathercg 도구가 안 보이면: Codex를 완전히 껐다 켜고 새 대화에서 이 글을 다시 붙여 넣기.
- 앱이나 AI 연결이 꺼져 있다고 나오면: 날씨 CG 앱을 켜고, 오른쪽 위 렌치 → 'AI 연결' → 'Codex가 이 앱을 쓰게 하기' 켜기.

[일할 때]
- CG 종류를 말하지 않으면 노말 CG로 하고, 지도는 의뢰에 맞게 골라. 하던 작업이 남아 있으면 지우기 전에 물어봐.
- 숫자와 지역은 앱이 받아 온 자료만 써. 내가 말하지 않은 색이나 꾸밈은 바꾸지 마.
- 다 되면 화면을 직접 확인하고, 한 일을 한국어로 짧게 알려 줘. 이미지 저장은 내가 말할 때만 해.
- 애니메이션도 만들 수 있어. 다 되면 앱에서 재생해서 보여 줘.
- 영상 저장과 애프터이펙트로 보내기는 내가 앱 위쪽 버튼을 직접 누를게.

[예시]
- 내일 아침 최저기온 칠하고 주요 도시 숫자도 달아줘
- 지금 발효 중인 특보 칠해줘
- 태풍 힌남노 기상청 자료로 9월 3일부터 6일까지 표시해줘
- 내일 미세먼지 예보 칠하고 지역마다 등급 넣어줘
- 서울지도에서 강남구 서초구는 빨강으로 칠하고 칠한 구만 이름 달아줘
- 서울지도에서 송파 강남 서초 → 강동 광진 성동 순서로 옅은 빨강에서 파랑으로 서서히 바뀌게 하고 나머지는 빨강으로 해줘
- 제목을 '전국 한파특보'로 바꾸고 이미지로 저장해줘`;
async function llmCopy(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch (e) { /* 아래 옛 방식 */ }
  const t = document.createElement('textarea'); t.value = txt; t.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* 못 함 */ } t.remove(); return ok;
}
// 묶음 안(순수 함수) — s = 메인의 상태(desktop/llm-link.js state), note = 방금 누른 것의 결과 한 줄, show = 첫 대화 글을 펼쳐 봄
function llmMenuHTML(s, note, show) {
  s = s || {};
  const pill = !s.on ? ['꺼짐', 'muted'] : s.busy ? ['작업 중', 'new'] : !s.registered ? ['연결 전', 'warn'] : ['켜짐', 'ok'];
  let h = '<div class="updNow">'
    + `<label class="swtch llmSw"><span>Codex가 이 앱을 쓰게 하기</span><em class="updPill" data-tone="${pill[1]}">${llmEsc(pill[0])}</em><input type="checkbox" id="llmOn"${s.on ? ' checked' : ''}></label>`
    + '<p class="hint updNote">켜 둔 동안만 Codex가 자료를 불러와 칠하고, 글자를 바꾸고, 이미지로 저장해요. 한 일은 되돌리기로 돌아가고, 파일을 지우거나 덮어쓰지 않아요.</p>';
  if (s.on) {
    h += '<div class="updNewBox">';
    if (!s.codex) h += '<p class="updEmpty">이 PC에 Codex가 없어요. Codex를 설치하고 한 번 켠 뒤 다시 열어 주세요.</p>';
    else if (s.registered) h += `<p class="updEmpty">${s.app ? 'Codex에 연결돼 있어요. 누르면 첫 글이 채워진 Codex 새 대화가 열려요. 보내기만 누르세요.' : 'Codex에 연결돼 있어요. 처음이면 아래 글을 복사해 Codex 첫 대화에 붙여 넣으세요.'}</p>`
      + `<div class="btns">${s.app ? '<button type="button" class="pri" data-llm-act="start">Codex로 시작</button>' : ''}<button type="button" class="${s.app ? 'llmCopy' : 'pri'}" data-llm-act="copy">첫 대화 글 복사</button></div>`
      + (show ? `<div class="llmFirst" tabindex="0">${llmEsc(LLM_FIRST)}</div>` : '')
      + `<div class="llmReg"><button type="button" class="updCheck" data-llm-act="show" aria-expanded="${show ? 'true' : 'false'}">${show ? '글 접기' : '글 보기'}</button><button type="button" class="updCheck" data-llm-act="off">연결 풀기</button></div>`;
    else h += `<p class="updEmpty">${s.other ? '다른 자리의 날씨 CG에 연결돼 있어요. 이 앱으로 바꿀까요?' : '이 PC에서 한 번만 하면 돼요. Codex 설정 파일에 이 앱을 적어 두고, 고치기 전 사본도 남겨요.'}</p>`
      + `<div class="btns"><button type="button" class="pri" data-llm-act="on">${s.other ? '이 앱으로 바꾸기' : 'Codex에 연결하기'}</button></div>`;
    if (s.last && s.last.at) { const d = new Date(s.last.at), p = (n) => String(n).padStart(2, '0'); h += `<p class="updEmpty llmLast">마지막으로 한 일 — ${llmEsc(s.last.title)} · ${p(d.getHours())}:${p(d.getMinutes())}</p>`; }
    h += '</div>';
  }
  if (note) h += `<p class="hint updNote llmNote">${llmEsc(note)}</p>`;
  return h + '</div>';
}
function llmMenuRender() { const b = $('#llmBox'); if (b) b.innerHTML = llmMenuHTML(_llm.state, _llm.note, _llm.show); llmStartRender(); }
const LLM_REG_ERR = {
  'no-codex': '이 PC에 Codex가 없어요.', 'no-bridge': '연결 프로그램이 없어요. 앱을 다시 설치해 주세요.', inline: 'Codex 설정 파일이 특별한 꼴이라 자동으로 못 적어요. 담당자에게 알려 주세요.',
  unsafe: 'Codex 설정 파일을 안전하게 고칠 수 없어 그대로 뒀어요. 담당자에게 알려 주세요.', write: 'Codex 설정 파일에 쓰지 못했어요. Codex를 끄고 다시 눌러 주세요.',
};
async function llmMenuAct(act) {
  const d = llmDesk(); if (!d) return;
  if (act === 'show') { _llm.show = !_llm.show; llmMenuRender(); return; }
  if (act === 'start') { llmMenuRender(); if (_closeMenu) _closeMenu(); llmStart(); return; }
  if (act === 'copy') {
    const ok = await llmCopy(LLM_FIRST); if (!ok) _llm.show = true;
    _llm.note = ok ? '복사했어요. Codex 새 대화에 붙여 넣고 보내세요.' : '복사하지 못했어요. 위 글을 직접 골라 복사해 주세요.';
    llmMenuRender(); return;
  }
  let r = null; try { r = await d.llmCodex(act === 'on'); } catch (e) { r = null; }
  if (r && r.ok) _llm.fresh = act === 'on';
  _llm.note = r && r.ok ? (act === 'on' ? 'Codex에 연결했어요. Codex를 완전히 껐다 켠 뒤, 새 대화에 첫 대화 글을 붙여 넣으세요.' : 'Codex 연결을 풀었어요.') : LLM_REG_ERR[r && r.err] || '하지 못했어요. 다시 눌러 주세요.';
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
// ===================== 'Codex로 시작' — 장면 설정 창 맨 위 띠(#cgsCodex)·설정 메뉴 단추(12-25 사용자) =====================
// 연결돼 있으면 곧바로 Codex 새 대화가 첫 글이 채워진 채 열린다(보내기는 사람이). 아니면 작은 창에서 먼저 연결한다. 여는 주소·글은 메인이 만든다(desktop/llm-link.js openCodex)
const LLM_EX = ['내일 아침 최저기온 칠하고 주요 도시 숫자도 달아줘', '지금 발효 중인 특보 칠해줘', '서울지도에서 송파 강남 서초 → 강동 광진 성동 순서로 옅은 빨강에서 파랑으로 바뀌게 해줘'];
const LLM_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const llmReady = (s) => !!(s && s.on && s.codex && s.registered);
// 창 안(순수 함수) — s = 메인의 상태, o = { opened(열었음), fresh(막 등록함), note }
function llmStartHTML(s, o) {
  s = s || {}; o = o || {};
  const ok = llmReady(s);
  const btn = (act, label, pri) => `<button type="button" class="tossBtn ${pri ? 'pri' : 'ghost'}" data-llm-start="${act}">${label}</button>`;
  const step = (n, done, off, title, desc, btns) => `<li class="llmStep${done ? ' done' : ''}${off ? ' off' : ''}"><span class="llmStepNo">${done ? LLM_CHECK : n}</span><div class="llmStepTxt"><b>${title}</b><p>${desc}</p>${btns ? `<div class="llmStepBtns">${btns}</div>` : ''}</div></li>`;
  const one = ok ? step(1, true, false, '날씨 CG와 Codex가 연결됐어요', '켜 둔 동안만 Codex가 이 앱을 움직여요. 한 일은 되돌리기로 돌아가고, 파일을 지우거나 덮어쓰지 않아요.')
    : !s.codex ? step(1, false, false, '이 PC에 Codex가 없어요', 'Codex를 설치하고 한 번 켠 뒤 다시 확인해 주세요.', btn('check', '다시 확인', true))
    : s.registered ? step(1, false, false, '연결을 켜 주세요', '켜 둔 동안만 Codex가 이 앱을 움직여요. 한 일은 되돌리기로 돌아가고, 파일을 지우거나 덮어쓰지 않아요.', btn('link', '켜기', true))
    : step(1, false, false, s.other ? '다른 자리의 날씨 CG에 연결돼 있어요' : 'Codex와 연결해 주세요', '이 PC에서 한 번만 하면 돼요. Codex 설정 파일에 이 앱을 적어 두고, 고치기 전 사본도 남겨요.', btn('link', s.other ? '이 앱으로 바꾸기' : 'Codex에 연결하기', true));
  const again = o.fresh ? '<b>Codex가 켜져 있었다면 먼저 완전히 껐다 켜 주세요.</b> 그래야 날씨 CG를 찾아요. ' : '';
  const two = step(2, false, !ok, o.opened ? 'Codex 새 대화를 열었어요' : 'Codex에서 말로 시키세요',
    o.opened ? '채워진 글을 보내면 연결을 확인하고, 무엇을 만들지 물어봐요. 날씨 CG 도구가 없다고 하면 Codex를 완전히 껐다 켠 뒤 [다시 열기]를 누르세요.'
      : s.app ? again + '첫 글이 채워진 새 대화가 열려요. 보내기만 누르세요.' : again + '아래 글을 복사해 Codex 새 대화에 붙여 넣고 보내세요.',
    !ok ? '' : s.app ? btn('open', o.opened ? '다시 열기' : 'Codex 새 대화 열기', !o.opened) + btn('copy', '첫 대화 글 복사') : btn('copy', '첫 대화 글 복사', true));
  return `<ol class="llmSteps">${one}${two}</ol>${o.note ? `<p class="llmStartNote" role="status">${llmEsc(o.note)}</p>` : ''}`
    + `<div class="llmEx"><b>그다음엔 이렇게 시켜 보세요</b><ul>${LLM_EX.map((t) => `<li>${llmEsc(t)}</li>`).join('')}</ul></div>`;
}
function llmStartRender() {
  const st = _llm.start; if (!st || !st.m.ov.isConnected) return;
  const h = llmStartHTML(_llm.state, { opened: st.opened, fresh: _llm.fresh, note: st.note }); if (h === st.html) return;
  const had = st.m.body.contains(document.activeElement);
  st.m.body.innerHTML = st.html = h;
  if (had) (st.m.body.querySelector('.tossBtn.pri') || st.m.card).focus({ preventScroll: true });   // 다시 그리며 사라진 단추의 포커스
}
async function llmStart() {
  const d = llmDesk(); if (!d) return;
  try { _llm.state = await d.llmState(); } catch (e) { /* 마지막 상태로 */ }
  const m = tossModal({ title: 'Codex로 시작', sub: '말로 시키면 Codex가 지도를 그려요', wide: true, onClose: () => { if (_llm.start && _llm.start.m === m) _llm.start = null; } });
  m.card.classList.add('llmStartCard');
  _llm.start = { m, opened: false, note: '', html: '' };
  m.body.onclick = (e) => { const b = e.target.closest('[data-llm-start]'); if (b && !b.disabled) { b.disabled = true; llmStartAct(b.dataset.llmStart); } };
  llmStartRender();
  if (llmReady(_llm.state) && _llm.state.app && !_llm.fresh) await llmStartAct('open');   // 이미 연결돼 있으면 바로 연다
}
async function llmStartAct(act) {
  const d = llmDesk(), st = _llm.start; if (!d || !st) return;
  const copied = '복사했어요. Codex 새 대화에 붙여 넣고 보내세요.', notCopied = '복사하지 못했어요. 설정(렌치) 메뉴의 AI 연결에서 [글 보기]로 직접 복사해 주세요.';
  st.note = '';
  if (act === 'copy') st.note = await llmCopy(LLM_FIRST) ? copied : notCopied;
  else if (act === 'open') {
    let r = null; try { r = await d.llmOpen(); } catch (e) { r = null; }
    if (r && r.ok) { st.opened = true; if (!startScreenOn()) closeCgSetup(); }   // 시작 화면이면 장면 설정 창은 둔다 — Codex 가 고르면(set_scene) 저절로 닫힌다
    else st.note = 'Codex를 열지 못했어요. ' + (await llmCopy(LLM_FIRST) ? '글을 복사해 뒀으니 Codex 새 대화에 붙여 넣으세요.' : notCopied);
  } else {
    if (act === 'link') {
      let s = null; try { s = await d.llmSet(true); } catch (e) { s = null; }
      if (!s || !s.on) st.note = '켜지 못했어요. 앱을 껐다 켠 뒤 다시 해 주세요.';
      else if (!s.registered) { let r = null; try { r = await d.llmCodex(true); } catch (e) { r = null; } if (r && r.ok) _llm.fresh = true; else st.note = LLM_REG_ERR[r && r.err] || '하지 못했어요. 다시 눌러 주세요.'; }
    }
    try { _llm.state = await d.llmState(); } catch (e) { /* 그대로 */ }
  }
  st.html = ''; llmMenuRender();   // 누른 단추를 되살리려고 꼭 다시 그린다
}
// Codex 가 화면을 바꾸기 시작하면 안내 창은 비킨다
function llmStartSeen(name, r) {
  _llm.fresh = false;
  const st = _llm.start; if (st && r && r.ok && !LLM_READ.has(name) && !startScreenOn()) st.m.close();
}
// 부팅 배선(js/boot.js) — 데스크톱만. 메인이 건넨 명령을 돌리고 답한다
function llmWire() {
  const d = llmDesk(), g = $('#cfgLlmGroup'), box = $('#llmBox');
  const band = $('#cgsCodex');
  if (g) g.hidden = !d;
  if (band) { band.hidden = !d; band.onclick = d ? llmStart : null; }
  if (!d) return;
  if (box) {
    box.onchange = (e) => { if (e.target && e.target.id === 'llmOn') llmMenuToggle(e.target.checked); };
    box.onclick = (e) => { const b = e.target.closest('[data-llm-act]'); if (b && !b.disabled) { b.disabled = true; llmMenuAct(b.dataset.llmAct); } };
  }
  d.onLlmState((s) => { if (s) { _llm.state = s; llmMenuRender(); } });
  d.onLlmCall(async (q) => { if (!q) return; const name = String(q.name || ''), r = await llmRun(name, q.args); d.llmReply(q.id, r); llmStartSeen(name, r); });
  d.llmState().then((s) => { _llm.state = s; llmMenuRender(); }, () => {});
  llmMenuRender();
}
