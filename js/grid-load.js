/* [모듈] js/grid-load.js — 격자 예보로 칠하기(11-19): 동네예보 5km 격자의 시각 기온·비/눈·강수량·적설·강수확률·하늘·바람·습도를 받아 시군 칠 + 5km 격자 그림으로. 불러오기·아침·낮 기온·그리기 바탕은 js/temp-load.js */
'use strict';

// ===================== 격자 예보 항목 =====================
// 사용자(11-19) '다른 항목들도 다 해줘' — 기온 5km 격자와 같은 API(nph-dfs_shrt_grd, 활용신청 한 번)의 다른 변수들.
//  when: 'tm'   = 아침 최저·낮 최고(도시 예보로 고르기 — js/temp-load.js)
//        'hour' = 한 시각(3시간 간격으로 고름)
//        'win3' = 3시간 칸(그 세 시간의 비/눈 형태를 합침 — 해설 '예상 강수지역 분포도'와 같은 칸)
//        'period' = 기간 합계(하루·이틀·전체 — 1시간 값을 더함)
//  색: ta = 해설 기온 색상표(TA_KMA) · steps = 정해진 값(범주) [값, 색, 이름] · bands = [이 값 이상, 색, 이름](첫 경계 아래 = 안 칠함).
//  bands 경계는 값 단위의 반 칸 아래(강수량·적설 1 → 4.5, 강수확률 10% → 15, 습도 5% → 27.5) — 띄엄띄엄 오는 값의 경계가 격자 점을 지나
//  계단처럼 각지지 않게(이름의 경계와 같은 칸이 칠해진다: 강수확률 20 = '20%', 10 = 안 칠함)
//  비/눈 색 = 해설 지도 [색상표](비 #60D47E · 눈/비 #3DC4E6 · 눈 #8E8EE6), 강수량 = 통보문 강수량 초록(RAIN_SCALE),
//  적설 = 통보문 적설 하양~보라(SNOW_SCALE), 강수확률 = 강수량 초록. 하늘·바람·습도는 새로 정함(바람 4·9·14 m/s = 단기예보 바람 세기 구분).
const GF_KINDS = {
  tm:  { name: '아침·낮 기온', when: 'tm' },
  tmp: { name: '시각 기온', vars: 'TMP', when: 'hour', ta: true, title: '예상 기온', unit: '단위 : ℃', u: '℃' },
  pty: { name: '비·눈', vars: 'PTY', when: 'win3', title: '비·눈 예상 지역', unit: '', empty: '비·눈 없음',
    steps: [[1, '#60D47E', '비'], [2, '#3DC4E6', '비/눈'], [3, '#8E8EE6', '눈'], [4, '#3FAF62', '소나기']] },
  // trace: 격자 1시간 강수량·적설은 '1mm(1cm) 미만'을 0으로 준다(11-19 확인 — 비·눈 오는 칸 대부분이 0) → 같은 시각 비/눈 형태(PTY)도 받아
  //        그 형태가 한 번이라도 있는데 합이 0인 칸은 첫 단계로(0.5). 강수량 = 비·비/눈·소나기, 적설 = 비/눈·눈.
  //        첫 경계 0.25 = 0.5 칸과 0 칸의 가운데 — 경계가 칸 모서리(계단)로 안 지게
  pcp: { name: '강수량', vars: 'PCP', when: 'period', trace: [1, 2, 4], title: '예상 강수량', unit: '단위 : mm', empty: '비 없음',
    bands: [[0.25, '#A9EFB0', '5mm 미만'], [4.5, '#6BE07A', '5~10mm'], [9.5, '#2ECC4A', '10~20mm'], [19.5, '#12A62B', '20~40mm'], [39.5, '#0B7220', '40~80mm'], [79.5, '#064515', '80mm 이상']] },
  sno: { name: '적설', vars: 'SNO', when: 'period', trace: [2, 3], title: '예상 적설량', unit: '단위 : cm', empty: '눈 없음',
    bands: [[0.25, '#B9D7F5', '3cm 미만'], [2.5, '#93BFEE', '3~5cm'], [4.5, '#7FA2E6', '5~10cm'], [9.5, '#8A86DC', '10~20cm'], [19.5, '#7A62C8', '20~30cm'], [29.5, '#5E3FA8', '30cm 이상']] },
  pop: { name: '강수확률', vars: 'POP', when: 'hour', title: '강수확률', unit: '단위 : %', empty: '20% 넘는 곳 없음',
    bands: [[15, '#A9EFB0', '20%'], [25, '#6BE07A', '30~40%'], [45, '#2ECC4A', '50~60%'], [65, '#12A62B', '70~80%'], [85, '#0B7220', '90% 이상']] },
  sky: { name: '하늘', vars: 'SKY', when: 'hour', title: '하늘 상태', unit: '',
    steps: [[1, '#FFD34D', '맑음'], [3, '#B8C2CF', '구름많음'], [4, '#7A8696', '흐림']] },
  wsd: { name: '바람', vars: 'WSD', when: 'hour', title: '바람 세기', unit: '단위 : m/s',
    bands: [[-1, '#BDE7FF', '4m/s 미만'], [4, '#5CC3F0', '4~9m/s'], [9, '#FFC24D', '9~14m/s'], [14, '#FF5A4D', '14m/s 이상']] },
  reh: { name: '습도', vars: 'REH', when: 'hour', title: '습도', unit: '단위 : %',
    bands: [[-1, '#E8B86B', '30% 미만'], [27.5, '#F3E08A', '30~50%'], [47.5, '#9FE0A0', '50~70%'], [67.5, '#5CC3E8', '70~90%'], [87.5, '#2F7FD8', '90% 이상']] },
};
const GF_ORDER = ['tm', 'tmp', 'pty', 'pcp', 'sno', 'pop', 'sky', 'wsd', 'reh'];

// 범주·구간 항목의 색 — { cat, hex[], pal[[r,g,b]], names[], idx(v) → 색 번호(-1 = 안 칠함) }. 기온 항목은 taGridStyle(js/temp-load.js)
function gfStyle(kind) {
  const K = GF_KINDS[kind];
  const rgb = (h) => { const v = parseInt(String(h).slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  if (K.steps) {
    const vals = K.steps.map((s) => s[0]), hex = K.steps.map((s) => s[1]);
    return { cat: true, hex, pal: hex.map(rgb), names: K.steps.map((s) => s[2]), idx: (v) => vals.indexOf(Math.round(v)) };
  }
  const th = K.bands.map((b) => b[0]), hex = K.bands.map((b) => b[1]);
  return { cat: false, hex, pal: hex.map(rgb), names: K.bands.map((b) => b[2]), idx: (v) => { let k = -1; for (let i = 0; i < th.length; i++) if (v >= th[i]) k = i; return k; } };
}

// 시각 글 'YYYYMMDDHH' — 글자 그대로의 시각을 UTC 로 셈(시간대·서머타임과 무관하게 더하고 빼기만)
const gfP2 = (n) => String(n).padStart(2, '0');
const gfD = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10) || 0);
const gfS = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${gfP2(d.getUTCMonth() + 1)}${gfP2(d.getUTCDate())}${gfP2(d.getUTCHours())}`; };
const gfAdd = (s, h) => gfS(gfD(s) + h * 3600e3);
// 발표 → [첫 발효, 끝 발효]. 2·5·8·11·14시 발표 = 글피 자정까지, 17·20·23시 = 그글피 자정까지(API허브 안내 — 2024-11-28 14시부터)
function gfRange(fc) {
  const h = +fc.slice(8, 10), days = h >= 17 ? 4 : 3;
  return [gfAdd(fc, 1), gfS(Date.UTC(+fc.slice(0, 4), +fc.slice(4, 6) - 1, +fc.slice(6, 8) + days + 1, 0))];
}
// 지금(그 컴퓨터 시각) 받을 수 있을 법한 발표 — 가장 최근 것부터 셋(발표 뒤 20분은 아직 안 올라왔을 수 있어 뺀다)
function gfLatestBases(now) {
  let t = new Date(now.getTime() - 20 * 60e3);
  t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours());
  while ((t.getHours() + 1) % 3 !== 0) t = new Date(t.getTime() - 3600e3);   // 2·5·8·11·14·17·20·23시
  const out = [];
  for (let k = 0; k < 3; k++) { out.push(`${t.getFullYear()}${gfP2(t.getMonth() + 1)}${gfP2(t.getDate())}${gfP2(t.getHours())}`); t = new Date(t.getTime() - 3 * 3600e3); }
  return out;
}
// 고를 거리 — kind 항목, fc 발표, nowH = 지금 'YYYYMMDDHH'(지난 시각은 뺌). 하나 = { key, hours[발효…], day, label, date(지도 날짜 글자), chip?, meta? }
function gfOptions(kind, fc, nowH) {
  const K = GF_KINDS[kind]; if (!K || !fc || K.when === 'tm') return [];
  const H = 3600e3, [first, end] = gfRange(fc), today = nowH.slice(0, 8);
  const t0 = gfD(first), tE = gfD(end), tN = gfD(nowH);
  const dd = (s) => +s.slice(6, 8), hh = (s) => +s.slice(8, 10);
  const relOf = (ymd) => TA_REL[taDayDiff(today, ymd)] || '';
  const rel = (ymd) => (relOf(ymd) ? `${relOf(ymd)}(${dd(ymd)}일)` : `${dd(ymd)}일`);
  const out = [];
  if (K.when === 'hour') {
    for (let t = Math.ceil(Math.max(t0, tN) / (3 * H)) * 3 * H; t <= tE; t += 3 * H) {
      const s = gfS(t), day = s.slice(0, 8);
      out.push({ key: s, hours: [s], day, chip: `${hh(s)}시`, label: `${rel(day)} ${hh(s)}시`, date: `${dd(s)}일 ${hh(s)}시` });
    }
  } else if (K.when === 'win3') {   // 칸 [s, s+3) = 발효 s+1·s+2·s+3시(1시간 값은 그 시각까지 한 시간)
    for (let t = Math.floor(Math.max(t0 - H, tN) / (3 * H)) * 3 * H; t + 3 * H <= tE; t += 3 * H) {
      if (t + H < t0) continue;
      const s = gfS(t), day = s.slice(0, 8), h0 = hh(s), h1 = h0 + 3;
      out.push({ key: s, hours: [gfS(t + H), gfS(t + 2 * H), gfS(t + 3 * H)], day, chip: `${h0}~${h1}`, label: `${rel(day)} ${h0}~${h1}시`, date: `${dd(s)}일 ${h0}~${h1}시` });
    }
  } else if (K.when === 'period') {   // 1시간 값 합계 — 발효 t 는 (t-1시, t] 한 시간 → 그 날짜에(자정 = 앞날 23~24시)
    const days = new Map();
    for (let t = Math.max(t0, tN + H); t <= tE; t += H) { const s = gfS(t), day = gfS(t - H).slice(0, 8); if (!days.has(day)) days.set(day, []); days.get(day).push(s); }
    const ds = [...days.keys()];
    const nm = (d) => relOf(d) || `${dd(d)}일`;
    for (const d of ds) {
      const hs = days.get(d), h0 = hh(gfAdd(hs[0], -1));
      out.push({ key: d, hours: hs, day: d, label: `${rel(d)}${hs.length < 24 ? ` ${h0}~24시` : ''}`, meta: `${hs.length}시간 합계`, date: `${dd(d)}일` });
    }
    for (let i = 0; i + 1 < ds.length; i++) {
      const hs = [...days.get(ds[i]), ...days.get(ds[i + 1])];
      out.push({ key: ds[i] + '-' + ds[i + 1], hours: hs, day: ds[i], label: `${nm(ds[i])}~${nm(ds[i + 1])}(${dd(ds[i])}~${dd(ds[i + 1])}일)`, meta: `${hs.length}시간 합계`, date: `${dd(ds[i])}~${dd(ds[i + 1])}일` });
    }
    if (ds.length > 2) {
      const hs = ds.flatMap((d) => days.get(d));
      out.push({ key: 'all', hours: hs, day: ds[0], label: `발표된 끝까지(${dd(ds[0])}~${dd(ds[ds.length - 1])}일)`, meta: `${hs.length}시간 합계`, date: `${dd(ds[0])}~${dd(ds[ds.length - 1])}일` });
    }
  }
  return out;
}
// 받은 시간별 판 → 한 판. hour = 그대로, win3(비/눈 형태) = 세 시간 합침(비+눈·비/눈 = 비/눈, 눈만 = 눈, 소나기만 = 소나기, 나머지 = 비),
// period = 더함(한 칸이 끝까지 비면 NaN). pty(같은 시각들의 비/눈 형태 판) + K.trace 면 합이 0인데 그 형태가 있던 칸 = 0.5('미만')
function gfCombine(K, list, pty) {
  if (list.length === 1 && !(pty && K.trace)) return list[0];
  const N = list[0].length, out = new Float32Array(N), tr = pty && K.trace ? new Set(K.trace) : null;
  for (let i = 0; i < N; i++) {
    if (K.when === 'win3') {
      let any = false, rain = false, snow = false, mix = false, show = false;
      for (const f of list) { const v = f[i]; if (v !== v) continue; any = true; if (v === 1) rain = true; else if (v === 2) mix = true; else if (v === 3) snow = true; else if (v === 4) show = true; }
      out[i] = !any ? NaN : mix || (snow && (rain || show)) ? 2 : snow ? 3 : rain ? 1 : show ? 4 : 0;
    } else {
      let s = 0, c = 0;
      for (const f of list) { const v = f[i]; if (v === v) { s += v; c++; } }
      out[i] = c ? s : NaN;
      if (tr && c && s <= 0 && pty.some((f) => tr.has(f[i]))) out[i] = 0.5;
    }
  }
  return out;
}

// ── 화면 ──
const GF_KIND_PREF = 'wcg_gf_kind';   // 마지막으로 고른 항목(이 컴퓨터 버릇 — localStorage)
let gfKind = (() => { try { const k = localStorage.getItem(GF_KIND_PREF); return GF_KINDS[k] ? k : 'tm'; } catch (e) { return 'tm'; } })();
let gfFc = '';            // 찾은 격자 발표 'YYYYMMDDHH'
let gfPickList = [];      // gfOptions
let gfPickIndex = -1;
let gfGot = null;         // 칠하기 직전에 받아 합친 판 { kind, w, f }
let gfSeq = 0;            // 받기 차례 — 그사이 다시 누르거나 새로 불러오면 앞 것은 버린다
const gfCache = new Map();   // '발표|발효|변수' → Float32Array(같은 발표 안에서 다시 칠할 때 안 받게, 160판까지)
const gfNowH = () => { const d = new Date(); return `${d.getFullYear()}${gfP2(d.getMonth() + 1)}${gfP2(d.getDate())}${gfP2(d.getHours())}`; };

function gfReset() {
  gfFc = ''; gfPickList = []; gfPickIndex = -1; gfGot = null; gfSeq++;
  gfCache.clear();
}
// 항목 칩(#gfKinds) — wire()가 한 번 만든다
function gfKindsWire() {
  const box = $('#gfKinds'); if (!box) return;
  box.textContent = '';
  for (const k of GF_ORDER) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gfChip gfKind'; b.dataset.kind = k; b.textContent = GF_KINDS[k].name;
    b.onclick = () => gfSetKind(k);
    box.append(b);
  }
  gfMarkKinds();
}
function gfMarkKinds() { for (const b of document.querySelectorAll('#gfKinds .gfKind')) b.setAttribute('aria-pressed', String(b.dataset.kind === gfKind)); }
function gfSetKind(k) {
  if (!GF_KINDS[k]) return;
  gfKind = k;
  try { localStorage.setItem(GF_KIND_PREF, k); } catch (e) { /* 이번 실행만 */ }
  gfShowPick();
}
// 고를 거리 그리기 — 아침·낮 = 기온 카드(taFillPick), 기간 = 카드, 시각·3시간 칸 = 날짜 줄마다 칩
function gfShowPick() {
  gfMarkKinds();
  const sel = $('#taPick'), row = $('#taPickRow'); if (!sel || !row) return;
  if (!taFc && !gfFc) { row.style.display = 'none'; return; }   // 아직 안 불러옴
  if (gfKind === 'tm') { taFillPick(taTmList); return; }
  const K = GF_KINDS[gfKind];
  gfPickList = gfOptions(gfKind, gfFc, gfNowH()); gfPickIndex = -1;
  sel.textContent = '';
  if ($('#taPickHead')) $('#taPickHead').textContent = K.when === 'period' ? '더할 기간 선택' : K.when === 'win3' ? '3시간 칸 선택' : '시각 선택';
  if (K.when === 'period') {
    sel.className = 'bulChoices';
    gfPickList.forEach((it, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bulChoice'; b.dataset.i = i; b.setAttribute('aria-pressed', 'false');
      const a = document.createElement('span'); a.className = 'bulChoiceName'; a.textContent = it.label;
      const m = document.createElement('span'); m.className = 'bulChoiceMeta'; m.textContent = `${K.name} · ${it.meta}`;
      b.append(a, m); b.onclick = () => gfPick(i); sel.append(b);
    });
  } else {
    sel.className = 'bulChoices gfWhen';
    const today = gfNowH().slice(0, 8);
    let rowEl = null, cur = '';
    gfPickList.forEach((it, i) => {
      if (it.day !== cur) {
        cur = it.day;
        rowEl = document.createElement('div'); rowEl.className = 'gfDay';
        const nm = document.createElement('span'); nm.className = 'gfDayName';
        const rel = TA_REL[taDayDiff(today, it.day)];
        nm.textContent = `${+it.day.slice(6, 8)}일${rel ? ` ${rel}` : ''}`;
        const chips = document.createElement('div'); chips.className = 'gfChips';
        rowEl.append(nm, chips); sel.append(rowEl);
      }
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'gfChip'; b.dataset.i = i; b.setAttribute('aria-pressed', 'false'); b.textContent = it.chip;
      b.onclick = () => gfPick(i);
      rowEl.lastChild.append(b);
    });
  }
  row.style.display = gfPickList.length ? '' : 'none';
  $('#taPaint').disabled = !gfPickList.length;
  if (gfPickList.length) gfPick(0);
  else if (taFc) $('#taInfo').textContent = gfFc ? `${K.name} — 고를 수 있는 때가 없어요(다시 불러와 주세요)` : '5km 격자 예보를 못 받아 이 항목은 칠할 수 없어요 — ‘예보 불러오기’를 다시 눌러 주세요';
}
function gfPick(i) {
  const it = gfPickList[+i]; if (!it) return;
  gfPickIndex = +i;
  for (const b of $('#taPick').querySelectorAll('[data-i]')) b.setAttribute('aria-pressed', String(+b.dataset.i === gfPickIndex));
  $('#taPaint').disabled = false;
  $('#taPaint').title = `${GF_KINDS[gfKind].name} · ${it.label} 칠하기`;
}

// 격자 한 판 받기(+ 캐시). 기상청이 가끔 같은 요청에 빈 판(전부 -99)·5xx·20초 넘는 멈춤을 줘서 두 번까지 다시 받는다.
// 403 = 이 키에 격자 활용신청이 안 됨(헬퍼가 기상청 본문을 버려 403만 온다 — 같은 키로 다른 예보는 받힘)
async function gfFetchOne(vars, fc, ef) {
  const key = `${fc}|${ef}|${vars}`;
  if (gfCache.has(key)) return { kind: 'ok', f: gfCache.get(key) };
  let last = null;
  for (let k = 0; k < 3; k++) {
    if (k) await new Promise((r) => setTimeout(r, 400 * k));
    let r;
    try { r = await fetch(WNS_HELPER + '/api/kma?u=' + encodeURIComponent(apiUrl('fctGrid', { FC: fc, EF: ef, VAR: vars }))); }
    catch (e) { return wrnHttpFail(0, e && e.message); }
    if (!r.ok) {
      let b = ''; try { b = await r.text(); } catch (e) { /* 본문 없음 */ }
      let f = /활용\s*신청/.test(b) ? { kind: 'apply' } : wrnHttpFail(r.status, b);
      if (f.kind === 'key' && f.maybeQuota) f = { kind: 'apply', detail: f.detail };
      if (f.kind === 'server' || f.kind === 'net') { last = f; continue; }   // 기상청이 잠깐 늦거나 끊김(헬퍼 502) — 다시
      return f;
    }
    let t;
    try { t = await r.text(); } catch (e) { return { kind: 'net', detail: e && e.message }; }
    const g = taGridRead(t);
    if (g.kind === 'ok') {
      gfCache.set(key, g.f);
      if (gfCache.size > 160) gfCache.delete(gfCache.keys().next().value);
      return g;
    }
    last = g;
    if (g.kind !== 'none') return g;
  }
  return last || { kind: 'other' };
}
// 여러 시각 받기(4개씩 동시에) → { kind:'ok', list } 또는 첫 실패(+ ef)
async function gfFetchMany(vars, fc, hours, onProg) {
  const out = new Array(hours.length);
  let next = 0, done = 0, bad = null;
  const work = async () => {
    while (!bad && next < hours.length) {
      const k = next++;
      const g = await gfFetchOne(vars, fc, hours[k]);
      if (g.kind !== 'ok') { if (!bad) bad = Object.assign({}, g, { ef: hours[k] }); return; }
      out[k] = g.f; done++;
      if (onProg) onProg(done, hours.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, hours.length) }, work));
  return bad || { kind: 'ok', list: out };
}
// 받을 수 있는 가장 최근 발표 찾기(불러오기 때) — 그 발표 4시간 뒤 기온 한 판으로 본다. 빈 판·서버 오류면 앞 발표로
async function gfProbe(stale) {
  const hp = await pingHelper();
  if (!hp.up) return { kind: 'helperOff' };
  let last = null;
  for (const fc of gfLatestBases(new Date())) {
    if (stale && stale()) return null;
    const g = await gfFetchOne('TMP', fc, gfAdd(fc, 4));
    if (g.kind === 'ok') { gfFc = fc; return g; }
    last = g;
    if (g.kind !== 'none' && g.kind !== 'server' && g.kind !== 'net') return g;   // 키·활용신청·헬퍼 문제는 앞 발표로 가도 같다
  }
  return last;
}

// [선택한 예보 칠하기](아침·낮 기온 말고) — 받고(여러 시각이면 진행 수), 합치고, 칠한다. 못 받으면 지도는 그대로
async function gfPaintGo() {
  const kind = gfKind, K = GF_KINDS[kind], w = gfPickList[gfPickIndex];
  if (!K || !w || !gfFc) return 0;
  const seq = ++gfSeq, btn = $('#taPaint'), fx = [btn];
  gfGot = null;
  btn.disabled = true;
  fxBusy(fx, true, { lines: 1, maxMs: 180000 });
  const n = w.hours.length * (K.trace ? 2 : 1);   // 강수량·적설은 비/눈 형태도 같이(K.trace)
  status(`${K.name} 5km 격자 받는 중…${n > 1 ? ` 0/${n}` : ''}`, true);
  let g, gp = null;
  try {
    const hp = await pingHelper();
    let got = 0;
    const prog = () => { got++; if (seq === gfSeq && n > 1) status(`${K.name} 5km 격자 받는 중… ${got}/${n}`, true); };
    g = !hp.up ? { kind: 'helperOff' } : await gfFetchMany(K.vars, gfFc, w.hours, prog);
    if (g.kind === 'ok' && K.trace) { gp = await gfFetchMany('PTY', gfFc, w.hours, prog); if (gp.kind !== 'ok') g = gp; }
  } catch (e) { g = { kind: 'other', detail: e && e.message }; }
  finally { fxBusy(fx, false); btn.disabled = !gfPickList.length; }
  if (seq !== gfSeq || gfKind !== kind || gfPickList[gfPickIndex] !== w) { status(''); return 0; }   // 그사이 바뀜
  if (g.kind !== 'ok') {
    const why = taGridWhy(g) + (g.ef && n > 1 ? ` (${+g.ef.slice(6, 8)}일 ${+g.ef.slice(8, 10)}시 자료)` : '');
    $('#taInfo').textContent = `${K.name} · ${w.label} — 못 받았어요: ${why} · 지도는 그대로예요`;
    status(`${K.name} 못 받았어요 — ${why}`, false, 'err');
    return 0;
  }
  gfGot = { kind, w, f: gfCombine(K, g.list, gp && gp.list) };
  return mapDrop(gfPaintPick, '#taPaint');
}
// 시군(시도)마다 값 — 조각 안 7×7 점(조각 안에 든 것만)의 격자 값 평균(범주 cat 는 가장 많은 값). 점이 하나도 안 들면 조각 중심. { id: 값 }
function gfZoneVals(f, cat) {
  const ctx = document.createElement('canvas').getContext('2d');
  const { cx0, cy0, scale } = MAP.proj, at = cat ? taGridCat : taGridAt;
  const val = (x, y) => {
    const th = taLccTh(x / scale + cx0), ra = taLccRa(2 * Math.atan(Math.exp(cy0 - y / scale)) - Math.PI / 2);
    return at(f, ra * Math.sin(th) + TA_LCC.XO, TA_LCC.ro - ra * Math.cos(th) + TA_LCC.YO);
  };
  const byId = new Map();
  for (const z of curZones()) { if (!byId.has(z.id)) byId.set(z.id, []); byId.get(z.id).push(z); }
  const out = {}, N = 7;
  for (const [id, zs] of byId) {
    const vs = [];
    for (const z of zs) {
      if (!z.bbox || !z.d) continue;
      const p = new Path2D(z.d), [x0, y0, x1, y1] = z.bbox;
      let hit = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const x = x0 + ((x1 - x0) * (a + 0.5)) / N, y = y0 + ((y1 - y0) * (b + 0.5)) / N;
        if (!ctx.isPointInPath(p, x, y)) continue;
        hit++;
        const v = val(x, y); if (v === v) vs.push(v);
      }
      if (!hit && z.cx != null) { const v = val(z.cx, z.cy); if (v === v) vs.push(v); }
    }
    if (!vs.length) continue;
    let v;
    if (cat) { const c = new Map(); let bc = 0; for (const x of vs) { const m = (c.get(x) || 0) + 1; c.set(x, m); if (m > bc) { bc = m; v = x; } } }
    else v = vs.reduce((s, x) => s + x, 0) / vs.length;
    out[id] = v;
  }
  return out;
}
// 그 값의 색으로 칠 { id: '#…' }(안 칠하는 값은 빠짐)
function gfZoneFills(f, sty) {
  const F = {};
  for (const [id, v] of Object.entries(gfZoneVals(f, sty.cat))) { const k = sty.idx(v); if (k >= 0) F[id] = sty.hex[k]; }
  return F;
}
// 칠하기(mapDrop 안 — 물결 사이에 한 번). 칠한 조각 수 반환
function gfPaintPick() {
  const g = gfGot; gfGot = null; if (!g) return 0;
  const K = GF_KINDS[g.kind], w = g.w;
  pushUndo();
  const st = S.style === 'sgg' || S.style === 'sido' ? S.style : 'sgg';
  if (S.style !== st) setStyle(st);
  const sty = taGridStyle(g.kind);
  const F = gfZoneFills(taGridField(g.f, 2, sty.cat), sty);
  S.fillsByStyle[st] = F;
  (S.softZonesByStyle ||= {})[st] = [];
  // 격자 판은 늘 저장(범례·다시 켜기) — 스위치가 꺼져 있으면 그림만 숨김(off)
  S.taGrid = { kind: g.kind, fmt: 2, v: taGridEnc16(g.f), fc: gfFc, ef: w.key, vars: K.vars, id: `${gfFc}-${g.kind}-${w.key}-${Date.now().toString(36)}` };
  if (!taGridWanted()) S.taGrid.off = 1;
  renderFills();
  taClearBul();
  const tx = autoTitleTexts(K.title, K.unit) | taSetDate(w.date);
  if (tx) { renderTexts(); titleUnitAside(); }
  refreshPanel();
  renderLegend();   // 범례 자동 항목 = 이 항목의 보이는 단계(gfLegendItems)
  const on = taGridShown(), n = Object.keys(F).length, unit = st === 'sido' ? '시도' : '시군';
  const parts = [on ? `5km 격자로 칠함(${unit} ${n}개 밑칠)` : `${unit} ${n}개 칠함`];
  if (sty.names) {
    const used = new Set(on ? _taGridCls : []);
    for (const c of Object.values(F)) { const i = sty.hex.indexOf(c); if (i >= 0) used.add(i); }
    const nm = sty.names.filter((_, i) => used.has(i));
    parts.push(nm.length ? nm.join('·') : (K.empty || '칠할 곳 없음'));
  } else if (on && _taGridRange) parts.push(`${_taGridRange[0]}~${_taGridRange[1]}${K.u || ''}`);
  if (w.hours.length > 1) parts.push(`${w.hours.length}시간 ${K.when === 'period' ? '합계' : '합침'}`);
  parts.push(`${tmShort(gfFc + '00')} 발표`);
  $('#taInfo').textContent = `${K.name} · ${w.label} · ${parts.join(' · ')}`;
  status(`${K.name} 색칠 — ${w.label} · ${parts.join(' · ')}`);
  fxArrive([fxSec('fct'), '#taPaint', $('#taInfo')]);
  return n || 1;
}
// 범례 자동 항목(data-maps.js autoLegendItems 가 먼저 묻는다) — 범주·구간 항목을 칠했으면 지도에 보이는 단계만, 아니면 null
function gfLegendItems() {
  const g = S.taGrid;
  if (!g || !(S.style === 'sgg' || S.style === 'sido')) return null;
  const K = GF_KINDS[taGridKind(g)]; if (!K || !(K.steps || K.bands)) return null;
  const sty = gfStyle(taGridKind(g)), used = new Set(taGridShown() ? _taGridCls : []);
  for (const c of Object.values(fills())) { const i = sty.hex.indexOf(String(c || '').toUpperCase()); if (i >= 0) used.add(i); }
  return sty.names.map((t, i) => ({ col: sty.hex[i], txt: t })).filter((_, i) => used.has(i));
}
