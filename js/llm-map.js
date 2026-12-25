/* [모듈] js/llm-map.js — AI 명령 둘째 묶음(js/llm-link.js LLM_CMDS 에 더함): 태풍 찾기·불러오기·기간·라벨·지명·모양, 지도 확대, 도시별 숫자 라벨, 특보 골라 보기, 밝기·범례 */
'use strict';

// 태풍은 사람이 고르는 창(chooseTyphoonFromList)을 띄우지 않고 같은 부품을 바로 부른다 — 자료 = 기상청(기본)·일본 기상청·미해군.
// 시각은 모두 한국 시각. 앱의 지점 시각(tmef)은 세계시라 typhoonDateTimeKST 로 바꿔 견준다.
const LLM_TYP_SRC = { kma: ['기상청', 'apihub'], jma: ['일본 기상청(JMA)', 'jma'], jtwc: ['미해군(JTWC)', 'jtwc'] };
const LLM_TYP_FIRST = 1977;   // 기상청 태풍 목록이 있는 첫 해
const LLM_LABEL_EVERY = { day: 24, '12h': 12, '6h': 6 };

// '2022-09-03' · '2022-09-03 09:00' → '2022-09-03' · '2022-09-03T09:00'
function llmDay(v, name) {
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2})(?:\D+(\d{2}))?)?\D*$/.exec(String(v == null ? '' : v).trim()), p = (n) => String(n).padStart(2, '0');
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || d.getUTCMonth() + 1 !== +m[2] || d.getUTCDate() !== +m[3] || +(m[4] || 0) > 24 || +(m[5] || 0) > 59) throw new Error(`${name} 은 'YYYY-MM-DD' 나 'YYYY-MM-DD HH:MM'(한국 시각)으로 주세요: ${v}`);
  return `${m[1]}-${p(m[2])}-${p(m[3])}` + (m[4] == null ? '' : `T${p(m[4])}:${m[5] || '00'}`);
}
// from·to → { from, to }(안 준 쪽은 ''), 거꾸로면 오류
function llmSpan(a) {
  const from = a.from ? llmDay(a.from, 'from') : '', to = a.to ? llmDay(a.to, 'to') : '';
  if (from && to && _typRangeNorm(from, false) > _typRangeNorm(to, true)) throw new Error('from 이 to 보다 뒤예요.');
  return { from, to };
}
const llmKst = (tmef) => typhoonDateTimeKST(tmef).replace('T', ' ');
const llmTimes = (pts) => pts.map((p) => typhoonDateTimeKST(p.tmef)).filter(Boolean).sort();
const llmInSpan = (pts, s) => pts.filter((p) => { const d = typhoonDateTimeKST(p.tmef); return d && (!s.from || d >= _typRangeNorm(s.from, false)) && (!s.to || d <= _typRangeNorm(s.to, true)); });
const llmTypKey = (v) => String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/제?\s*\d+\s*호|태풍|[\s()·'"-]/g, '');

// ===================== 태풍 찾기 =====================
async function llmTypReady() {
  llmNeedScene();
  if (!apiKey()) throw new Error('기상청 API 인증키가 없어요. 사용자에게 앱 오른쪽 아래 [API 설정]에서 넣어 달라고 하세요.');
  const hp = await pingHelper(); if (!hp.up) throw new Error('앱의 자료 받기 기능이 응답하지 않아요. 사용자에게 앱을 껐다 켜 달라고 하세요.');
}
const llmTypInfo = (w) => ({ year: +w.year, number: +w.tno, name: w.kmaName, english: w.englishName, from: llmKst(w.start), to: w.end ? llmKst(w.end) : '활동 중' });
// 활동 기간이 from~to 와 겹치나(목록 항목)
function llmTypMeets(w, s) {
  const a = typhoonDateTimeKST(w.start), b = typhoonDateTimeKST(w.end) || '9999';
  return !!a && (!s.to || a <= _typRangeNorm(s.to, true)) && (!s.from || b >= _typRangeNorm(s.from, false));
}
// 태풍 하나 가리키기 { name, number, year } → 기상청 목록 항목. 이름만이면 올해부터 거슬러 찾는다(가장 최근 그 이름)
async function llmTypFind(q, s) {
  const now = new Date().getFullYear(), nm = llmTypKey(q.name), num = +q.number || +((/제?\s*(\d+)\s*호/.exec(String(q.name || '')) || [])[1] || 0);
  if (!nm && !num) throw new Error('태풍의 name 이나 number 를 주세요.');
  const hit = (w) => (!num || +w.tno === num) && (!nm || llmTypKey(w.kmaName) === nm || llmTypKey(w.englishName) === nm);
  const y0 = +q.year || +(s.from || s.to || '').slice(0, 4) || 0;
  if (y0 && (y0 < LLM_TYP_FIRST || y0 > now)) throw new Error(`태풍 자료는 ${LLM_TYP_FIRST}년부터 ${now}년까지 있어요.`);
  if (y0 || !nm) {
    const list = await getTyphoonCatalog(y0 || now); if (!list.length) throw new Error(`${y0 || now}년 태풍 목록을 못 받았어요. 잠시 뒤 다시 하세요.`);
    const w = list.find(hit); if (w) return w;
    throw new Error(`${y0 || now}년에 없는 태풍이에요: ${[num ? num + '호' : '', q.name || ''].filter(Boolean).join(' ')}. 그해 태풍: ${list.map((x) => `${x.tno}호 ${x.kmaName}`).join(', ')}`);
  }
  let got = 0;
  for (let y = now; y >= LLM_TYP_FIRST; y -= 6) {
    const lists = await Promise.all(Array.from({ length: Math.min(6, y - LLM_TYP_FIRST + 1) }, (_, k) => getTyphoonCatalog(y - k)));
    for (const l of lists) { got += l.length; const w = l.filter(hit).pop(); if (w) return w; }
  }
  throw new Error(got ? `그런 이름의 태풍을 못 찾았어요: ${q.name}. year 와 number 로 주거나 find_typhoons 로 찾아보세요.` : '태풍 목록을 못 받았어요. 잠시 뒤 다시 하세요.');
}
// 기상청 전체 실제 경로(지난 태풍)
async function llmTypTrack(w) {
  const raw = await kmaRequest(`https://apihub.kma.go.kr/api/typ01/url/typ_data.php?YY=${w.year}&typ=${w.tno}&mode=0&disp=1&help=0&authKey=${encodeURIComponent(apiKey())}`, 0).p;
  const points = parseTypNow(raw || '').filter((c) => c[1].trim() === w.year && +c[2] === +w.tno).map(typPointFromRow);
  if (points.length < 2) throw new Error(`${w.name} 경로 자료를 못 받았어요. 잠시 뒤 다시 하세요.`);
  return { ...w, archive: true, points };
}
// 기상청 지금 활동 중(실황 + 예상경로, 열대저압부 포함)
async function llmTypNow() {
  _kmaDropRecent();
  const [t, d] = await Promise.all([_typScanRecent(typhoonApiUrl, 0, 3, false), _typScanRecent(typhoonTdUrl, 1, 1, true)]);
  return t || d ? enrichTyphoonNames(parseKmaTyphoonList(t ? t.text : '', d ? d.text : '')) : [];
}
// 미해군 활동 중 — 앱의 목록·통보문 읽기 그대로
async function llmTypJtwc() {
  if (!jtwcCanFetch()) throw new Error('미해군 자료는 데스크톱 앱에서만 받아요.');
  const r = await jtwcGet(JTWC_RSS); if (!r.ok) throw new Error(jtwcErrText(r));
  const rss = parseJtwcRss(r.text); if (!rss.valid) throw new Error(jtwcErrText({ err: 'format', what: 'rss' }));
  const near = rss.storms.filter((x) => x.rank === 0);
  return (await Promise.all((near.length ? near : rss.storms).map(async (x) => { const q = await jtwcGet(x.path); return q.ok ? parseJtwcTcw(q.text) || [] : []; }))).flat();
}
const llmTypNames = (list) => list.map((w) => `${/^\d+$/.test(String(w.tno)) ? w.tno + '호 ' : ''}${w.name}`).join(', ');
// 목록에서 부탁한 태풍 고르기 — want 가 없으면 하나뿐일 때만(열대저압부는 태풍이 없을 때만)
function llmTypPick(list, want, en) {
  if (!want) { const ty = list.filter((w) => !w.td), a = ty.length ? ty : list; return a.length === 1 ? a : null; }
  const nm = llmTypKey(want.name), e = llmTypKey(en), num = +want.number || 0;
  const hit = list.filter((w) => (nm && llmTypKey(w.kmaName || w.name).includes(nm)) || (e && llmTypKey(w.name).includes(e)) || (num && !w.basin && +String(w.tno).slice(-2) === num));
  return hit.length === 1 ? hit : null;
}
// 부탁 하나(기관 src · 태풍 want · 발표 시각 at) → 그릴 목록 한 개 이상. 없으면 throw(사람 말)
async function llmTypGet(src, want, s, at) {
  if (src === 'jma' || src === 'jtwc') {
    const list = src === 'jma' ? (await jmaTyphoonList()) || [] : await llmTypJtwc();
    if (!list.length) throw new Error(`${LLM_TYP_SRC[src][0]}: 지금 활동 중인 태풍이 없어요(지난 태풍은 기상청 자료만 있어요).`);
    let en = ''; if (want && want.name && /[가-힣]/.test(want.name)) { try { en = (await llmTypFind(want, s)).englishName; } catch (e) { /* 이름 못 바꿈 */ } }
    const hit = llmTypPick(list, want, en); if (!hit) throw new Error(`${LLM_TYP_SRC[src][0]}: 어느 태풍인지 못 정했어요. 지금 있는 것: ${llmTypNames(list)}`);
    return hit;
  }
  if (at) {   // 그때 발표된 실황 + 예상경로
    const f = await _typPastFind(new Date(Date.parse(at.length > 10 ? at + ':00' : at + 'T12:00:00') - 9 * 3600e3));   // 발표 시각(tm)은 세계시 숫자라 9시간 앞으로
    if (!f) throw new Error('그 무렵(앞뒤 이틀) 기상청이 발표한 태풍이 없어요.');
    const list = await enrichTyphoonNames(parseKmaTyphoonList(f.raw, f.tdRaw)), when = llmKst(f.usedTm); for (const w of list) w.llmAt = when;
    const hit = llmTypPick(list, want); if (!hit) throw new Error(`그때 활동하던 태풍이 여러 개이거나 부탁한 태풍이 없어요. 있던 것: ${llmTypNames(list)} — number 로 골라 주세요.`);
    return hit;
  }
  const today = Date.now(), old = (w) => w.end && Date.parse(typhoonDateTimeKST(w.end) + ':00+09:00') < today - 36 * 3600e3;   // 끝난 지 하루 반 넘음 = 지난 태풍
  if (want) {
    const w = await llmTypFind(want, s); if (old(w)) return [await llmTypTrack(w)];
    const hit = (await llmTypNow()).filter((x) => +x.tno === +w.tno && !x.td); return hit.length ? hit : [await llmTypTrack(w)];
  }
  if (s.from || s.to) {   // 이름 없이 날짜만 — 그 기간에 활동한 태풍
    const y = +(s.from || s.to).slice(0, 4), list = (await getTyphoonCatalog(y)).filter((w) => llmTypMeets(w, s));
    if (!list.length) throw new Error('그 기간에 활동한 태풍이 없어요(기상청 목록).');
    if (list.length > 1) throw new Error(`그 기간에 태풍이 ${list.length}개예요. 어느 것인지 사용자에게 묻거나 typhoons 로 골라 주세요: ${JSON.stringify(list.map(llmTypInfo))}`);
    return llmTypGet(src, { number: +list[0].tno, year: y }, s, '');
  }
  const list = await llmTypNow(); if (!list.length) throw new Error('지금 활동 중인 태풍·열대저압부가 없어요(기상청). 지난 태풍이면 typhoons 에 이름·연도를 주세요.');
  const hit = llmTypPick(list, null); if (!hit) throw new Error(`지금 활동 중인 태풍이 여러 개예요. 어느 것인지 묻거나 number 로 골라 주세요: ${llmTypNames(list)}`);
  return hit;
}

// ===================== 태풍 그림 =====================
// 지금 보이는 지점들(단일 = 표시 기간 안, 비교 = 켜 둔 선 모두)
function llmTypShown() {
  if (isTyphoonCompare()) return ((S.typhoon || {}).compare || []).filter((c) => c.show).flatMap(compareVisiblePoints);
  const pts = curTyphoonPoints(); return pts.filter((_, i) => typhoonIdxInRange(pts, i));
}
function llmTypInfoNow() {
  const T = S.typhoon || {}, span = (pts) => { const t = llmTimes(pts); return t.length ? `${t[0].replace('T', ' ')} ~ ${t[t.length - 1].replace('T', ' ')}` : ''; };
  const places = (T.places || []).filter((p) => !p.off).map((p) => p.name);
  if (isTyphoonCompare()) return { lines: (T.compare || []).map((c) => ({ name: c.name, color: c.color, shown: !!c.show, showing: span(compareVisiblePoints(c)), data: span(c.points || []), labels: (c.labels || []).filter((l) => !l.off).length })), places };
  const pts = curTyphoonPoints(), cur = (T.whichList || [])[T.whichSel || 0] || {}, ni = typhoonNowIdx(pts), real = pts.filter((p) => !p.fcst && p.tmef);
  return { name: T.name, sample: !T.fromApi, source: cur.archive ? '실제로 지나간 길' : '실황 + 예상경로', data: span(pts), showing: T.rangeOn ? span(llmTypShown()) : '전체', now_point: pts[ni] ? llmKst(pts[ni].tmef) : '', last_real: real.length ? llmKst(real[real.length - 1].tmef) : '',
    strongest: pts.length ? Math.max(...llmTypShown().map((p) => p.ws || 0)) + 'm/s' : '', places };
}
// 라벨을 달 지점 고르기(순수 함수) — vis = [{ i, t('YYYY-MM-DDTHH:mm') }] 시간 순. day = 날마다 오전 9시에 가장 가까운 곳, 6h·12h = 그 간격, ends = 처음과 끝
function llmLabelIdx(vis, every) {
  if (!vis.length || every === 'none') return [];
  if (every === 'ends') return [...new Set([vis[0].i, vis[vis.length - 1].i])];
  const step = LLM_LABEL_EVERY[every]; if (!step) return [];
  const best = new Map();
  for (const v of vis) {
    const h = +v.t.slice(11, 13) + +v.t.slice(14, 16) / 60, slot = Math.round((h - 9) / step), off = Math.abs(h - 9 - slot * step), k = step === 24 ? v.t.slice(0, 10) : v.t.slice(0, 10) + '|' + slot, o = step === 24 ? Math.abs(h - 9) : off;
    if ((step === 24 || o <= 1.5) && (!best.has(k) || o < best.get(k).o)) best.set(k, { i: v.i, o });
  }
  return [...best.values()].map((v) => v.i).sort((a, b) => a - b);
}
// 가장 가까운 지점(3시간 안) — { i, p }
function llmTypAt(pts, at) {
  const t = llmDay(at, 'at'), want = Date.parse((t.length > 10 ? t : t + 'T09:00') + ':00Z'); let best = null;
  pts.forEach((p, i) => { const d = typhoonDateTimeKST(p.tmef); if (!d) return; const o = Math.abs(Date.parse(d + ':00Z') - want); if (!best || o < best.o) best = { i, p, o }; });
  if (!best || best.o > 3 * 3600e3) { const ts = llmTimes(pts); throw new Error(`그 시각 자료가 없어요: ${at}. 자료 기간 ${(ts[0] || '').replace('T', ' ')} ~ ${(ts[ts.length - 1] || '').replace('T', ' ')}`); }
  return best;
}
// 경로를 촘촘한 점으로(라벨이 길을 덜 가리게)
function llmPathPts(sp) {
  const o = [];
  sp.forEach((p, k) => { const q = sp[k + 1]; o.push([p.x, p.y, 9000]); if (!q) return; const n = Math.min(30, Math.floor(Math.hypot(q.x - p.x, q.y - p.y) / 22)); for (let i = 1; i < n; i++) o.push([p.x + (q.x - p.x) * i / n, p.y + (q.y - p.y) * i / n, 1000]); });
  return o;
}
// 지명 이름표 → 자리 잡을 것 { items, refs } 와 그대로 두고 비켜 갈 것 walls. move(지명)이 참인 것만 옮긴다. 부지명(작은 흰 글씨)은 선이 없어 점 바로 옆 — subs(llmSubSpot 이 아래·위·옆에서 고른다)
function llmTypPlaces(move) {
  const items = [], refs = [], walls = [], dots = [], subs = [];
  for (const g of svg.querySelectorAll('#L_typhoonLabels [data-place-label]')) {
    const pl = (S.typhoon.places || []).find((p) => p.id === g.dataset.placeLabel), r = zoneRectRoot(g); if (!pl || !(r.x1 > r.x0)) continue;
    const [x, y] = camProjectXY(...typhoonXY(pl.lon, pl.lat)); dots.push([x, y, 3000]);
    if (!move(pl)) { walls.push(r); continue; }
    if (pl.sub) { subs.push({ pl, x, y, w: r.x1 - r.x0, h: r.y1 - r.y0 }); continue; }
    items.push({ pts: [[x, y, 1]], w: r.x1 - r.x0, h: r.y1 - r.y0, leader: true, side: true }); refs.push((p) => { pl.ox = Math.round(p.x - x); pl.oy = Math.round(p.y - y); });
  }
  return { items, refs, walls, dots, subs };
}
// 부지명 글씨 자리(순수 함수) — 점 아래가 원칙, 경로·아이콘·다른 글자를 덮으면 위·오른쪽·왼쪽·대각선, 그래도 덮으면 조금 더 떨어진 곳(점이 태풍 아이콘 밑일 때). → { ox, oy, r(차지한 네모) }
function llmSubSpot(s, walls, busy) {
  const at = ([ox, oy, far = 0]) => ({ ox, oy, far, r: { x0: s.x + ox - s.w / 2, x1: s.x + ox + s.w / 2, y0: s.y + oy - s.h / 2, y1: s.y + oy + s.h / 2 } }), side = Math.round(s.w / 2 + 9);
  const cost = ({ r, far }) => far + walls.reduce((n, b) => n + (r.x0 < b.x1 && b.x0 < r.x1 && r.y0 < b.y1 && b.y0 < r.y1 ? 20000 : 0), 0) + busy.reduce((n, [x, y, w]) => n + (x > r.x0 - 3 && x < r.x1 + 3 && y > r.y0 - 1 && y < r.y1 + 1 ? w : 0), 0) + (r.x0 < 4 || r.x1 > 1916 || r.y0 < 4 || r.y1 > 1076 ? 50000 : 0);
  const spots = [0, 10, 20, 30].flatMap((g) => [[0, 16 + g, g * 20], [0, -16 - g, g * 20], [side + g, 0, g * 20], [-side - g, 0, g * 20], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [a * (side + g), b * (12 + g), 30 + g * 20])]);
  return spots.map(at).map((c) => ({ c, n: cost(c) })).reduce((a, b) => (b.n < a.n ? b : a)).c;
}
// 촘촘한 지점은 아이콘을 솎는다(지난 태풍은 3시간마다라 겹쳐 뭉친다) — 라벨 단 지점은 남기고, 나머지는 화면에서 42 넘게 떨어진 것만
function llmTypThin() {
  const pts = curTyphoonPoints(), cur = ((S.typhoon || {}).whichList || [])[S.typhoon.whichSel || 0]; if (isTyphoonCompare() || !cur || !cur.archive) return;
  const sp = typhoonScreenPts(pts).filter((p) => typhoonIdxInRange(pts, p.idx)), lab = new Set(labelList().filter((b) => !b.off).map((b) => b.idx)), keep = sp.filter((p) => lab.has(p.idx));
  const far = (p) => keep.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= 42);
  for (const p of sp) if (!lab.has(p.idx) && far(p)) keep.push(p);
  const on = new Set(keep.map((p) => p.idx)); for (const p of sp) { if (on.has(p.idx)) delete pts[p.idx].noIcon; else pts[p.idx].noIcon = true; }
}
const llmTextWalls = () => (S.texts || []).filter((t) => !t.off && String(t.txt || '').trim()).map((t) => itemRect('text', t.id)).filter(Boolean);
// 날짜 라벨·지명·비교 이름표 자리 — 서로·경로·제목·범례와 안 겹치게. only = 새로 만든 것의 id(없으면 전부)
function llmTypPlace(only) {
  const P = llmTypPlaces((pl) => !only || only.has(pl.id)), items = [...P.items], refs = [...P.refs], hard = P.walls.concat(llmTextWalls()), busy = [...P.dots];
  const lg = svg.querySelector('#L_legend g[data-kind="legend"]'); if (lg) { const r = zoneRectRoot(lg); if (r.x1 > r.x0) hard.push(r); }
  if (!isTyphoonCompare()) {
    const pts = curTyphoonPoints(), sp = typhoonScreenPts(pts).filter((p) => typhoonIdxInRange(pts, p.idx)), at = new Map(sp.map((p) => [p.idx, p])); busy.push(...llmPathPts(sp));
    for (const b of labelList()) {
      const p = at.get(b.idx), r = !b.off && p && itemRect('label', b.id); if (!r) continue;
      if (only && !only.has(b.id)) { hard.push(r); continue; }
      items.push({ pts: [[p.x, p.y, 1]], w: r.x1 - r.x0, h: r.y1 - r.y0, leader: true, side: true }); refs.push((q) => { b.x = q.x; b.y = q.y; });
    }
  } else {
    const names = [...svg.querySelectorAll('#L_typhoonLabels > g:not([data-place-label]) > text')];
    for (const c of S.typhoon.compare) {
      if (!c.show) continue;
      const sp = compareScreenPts(compareVisiblePoints(c), null), map = compareVisibleIdxMap(c), end = sp[sp.length - 1]; busy.push(...llmPathPts(sp));
      const nm = c.showName !== 0 && end && names.find((t) => t.textContent === c.name);   // 이름표 = 선 끝 오른쪽이 원칙, 겹치면 비킴
      if (nm) { const r = zoneRectRoot(nm), w = r.x1 - r.x0, h = r.y1 - r.y0; items.push({ pts: [[end.x, end.y, 1]], w, h, home: [end.x + 13 + w / 2, end.y - 4], clear: true }); refs.push((q) => { c.labelPos = { x: Math.round(q.x - w / 2), y: q.y }; }); }
      for (const l of c.labels || []) { const p = map[l.idx] != null && sp.find((q) => q.idx === map[l.idx]); if (!l.off && p && l._w) { items.push({ pts: [[p.x, p.y, 1]], w: l._w, h: l._h, leader: true, side: true }); refs.push((q) => { l.x = q.x; l.y = q.y; }); } }
    }
  }
  const icons = P.subs.length ? [...svg.querySelectorAll('#L_typhoon title')].map((t) => zoneRectRoot(t.parentNode)).filter((r) => r.x1 > r.x0) : [];   // 태풍 아이콘(이름 붙은 것 = 태풍 하나 지도의 큰 아이콘)
  for (const s of P.subs) { const c = llmSubSpot(s, hard.concat(icons), busy); s.pl.ox = c.ox; s.pl.oy = c.oy; hard.push(c.r); }   // 부지명 먼저 — 큰 이름표·날짜 라벨이 비켜 간다
  if (items.length) labelPlace(items, hard, busy.length ? busy : [[-99, -99, 1]], 1920, 1080).forEach((p, i) => refs[i](p));
}
// 표시 기간 켜기(빈 값이면 전체로)
function llmTypRange(s) {
  const T = S.typhoon, on = s.from || s.to ? 1 : 0, bad = [];
  if (isTyphoonCompare()) {
    for (const c of T.compare) { const n = on ? llmInSpan(c.points || [], { from: s.from.slice(0, 10), to: s.to.slice(0, 10) }).length : 2; if (n < 2) { bad.push(c.name); continue; } c.rangeOn = on; c.rangeFrom = s.from.slice(0, 10); c.rangeTo = s.to.slice(0, 10); }
    return bad;
  }
  T.rangeOn = on; T.rangeFrom = s.from; T.rangeTo = s.to;
  return bad;
}
// 날짜 라벨 다시 달기 — every 에 맞춰(손으로 고친 라벨도 바뀐다)
function llmTypLabels(every) {
  const visOf = (pts, ok) => pts.map((p, i) => ({ i, t: typhoonDateTimeKST(p.tmef) })).filter((v) => v.t && ok(v.i));
  if (isTyphoonCompare()) { for (const c of S.typhoon.compare) { const m = compareVisibleIdxMap(c); c.labels = llmLabelIdx(visOf(c.points || [], (i) => m[i] != null), every).map((idx) => ({ idx })); } return; }
  const pts = curTyphoonPoints(); setLabelList(llmLabelIdx(visOf(pts, (i) => typhoonIdxInRange(pts, i)), every).map((i) => makeTyphoonLabel(i, pts[i], 'r')));
}
// 다 바꾼 뒤 한 번에 — 화면 맞춤·패널·라벨 자리
function llmTypDone(o) {
  if (o.fit) setTyphoonDefaultView(llmTypShown());
  llmTypThin(); renderAll();
  if (o.place) { llmTypPlace(o.only); renderAll(); }
  buildTyphoonPanel(); if (isTyphoonCompare()) buildCompareSection(); buildTyphoonPlacesPanel();
  refreshPanel(); renderSel();
}
const llmNeedTyphoon = () => { llmNeedScene(); if (!isTyphoon()) throw new Error('태풍 지도가 아니에요. load_typhoon 으로 먼저 태풍을 불러오세요.'); };

// ===================== 지도 확대 =====================
// 화면 상자 r 이 안전 영역 가운데에 오게 S.map 을 — 제목(왼쪽)을 피한 자리. max = 가장 크게 볼 배율
function llmFitRect(r, pad, max) {
  const v = S.vfBar || {}, vf = S.res === '1920x1080-vf', vx = +v.x || 1118;   // 노말 VF 는 오른쪽 배경판 안(제목 바 아래)만 보인다
  const [X0, X1, Y0, Y1] = vf ? [vx + 20, vx + (+v.w || 705) - 20, (+v.y || 134) + (+v.h || 111) + 20, 906] : [620, 1840, 70, 1010], w = Math.max(8, r.x1 - r.x0), h = Math.max(8, r.y1 - r.y0);
  const k = Math.min((X1 - X0) / (w * pad), (Y1 - Y0) / (h * pad)), s = Math.min(max, S.map.s * k), f = s / S.map.s, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  return { x: Math.round((X0 + X1) / 2 - (cx - S.map.x) * f), y: Math.round((Y0 + Y1) / 2 - (cy - S.map.y) * f), s: Math.round(s * 1000) / 1000 };
}
// 지금 지도·CG 종류의 처음 위치 — 저장된 배치에서, 없으면 앱 기본
function llmHomeMap() {
  if (isTyphoon()) return null;
  const all = loadPresets(), p = all[presetKey()] || all[Object.keys(all).find((k) => k.startsWith(presetKey().split('|').slice(0, 2).join('|')) && all[k].map) || ''];
  return p && p.map ? { ...p.map } : null;
}
// 크게 본 본토를 가리는 섬 상자(제주·울릉·옹진)는 화면 밖으로 비켜 둔다(처음 크기로 돌리면 제자리). keep = 크게 볼 지역에 든 섬
function llmInsetsAway(back, keep) {
  if (curStyle().noInsets) return 0;
  const pts = back ? [] : labelZonePts([...new Set(curZones().filter((z) => !z.inset).map((z) => z.id))]), move = new Set(); let n = 0;
  for (const [k, c] of Object.entries(S.insets)) {
    if (c.homeX != null) { c.box[0] = c.homeX; delete c.homeX; }
    const [x, y, w, h] = c.box; if (!back && !keep.has(k) && pts.some((p) => p[0] > x - 8 && p[0] < x + w + 8 && p[1] > y - 8 && p[1] < y + h + 8)) move.add([x, y, w, h].join());
  }
  for (const c of Object.values(S.insets)) if (move.has(c.box.join())) { c.homeX = c.box[0]; c.box[0] = -4000; n++; }   // 울릉·독도처럼 같은 상자를 쓰는 것은 함께
  renderInsets();
  return n;
}

// ===================== 도시 숫자 라벨 =====================
const LLM_CITIES = ['서울', '춘천', '강릉', '청주', '대전', '안동', '전주', '광주', '목포', '대구', '부산', '제주'];
const LLM_METRO = new Set(['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '제주']);   // 이름이 곧 시도 — 조각이 여럿이면 합쳐 하나로
const llmMean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
// 지금 칠한 예보의 구역 값 → { name, of(구역 id 들) → { txt, fill } | null }. 칠한 색과 맞는 것만(그 뒤 다른 색을 칠했거나 되돌렸으면 없음)
function llmValues() {
  const F = fills(), g = S.taGrid, kind = g ? taGridKind(g) : 'tm', K = GF_KINDS[kind];
  if (kind === 'tm') {
    const V = _taLast && _taLast.st === S.style ? _taLast.vals : {};
    return { name: '기온', of: (ids) => { const v = llmMean(ids.filter((id) => V[id] != null && F[id] === taKmaColor(V[id])).map((id) => V[id])); return v == null ? null : { txt: Math.round(v) + '℃', fill: taKmaColor(v) }; } };
  }
  const f = taGridDec16(g.v); if (!f || !K) return null;
  const sty = taGridStyle(kind), V = gfZoneVals(taGridField(f, 2, sty.cat), sty.cat);
  return { name: K.name, of: (ids) => {
    const vs = ids.map((id) => V[id]).filter((v) => v != null), v = sty.cat ? vs[0] : llmMean(vs); if (v == null) return null;
    const k = sty.idx(v), fill = k >= 0 ? sty.hex[k] : '';
    const txt = kind === 'wsd' ? Math.round(v) + 'm/s' : kind === 'reh' ? Math.round(v) + '%' : kind === 'pop' ? Math.round(v / 10) * 10 + '%' : K.steps || K.bands ? sty.names[k] || '' : Math.round(v) + (K.u || '');
    return txt && fill ? { txt, fill } : null;
  } };
}

Object.assign(LLM_CMDS, {
  async find_typhoons(a) {
    await llmTypReady();
    if (a.year == null && !a.name) {
      const list = await llmTypNow();
      return { active: list.map((w) => ({ number: +w.tno || w.tno, name: w.name, ...(w.td ? { tropical_depression: true } : {}), data: llmTimes(w.points).filter((_, i, x) => !i || i === x.length - 1).join(' ~ ').replace(/T/g, ' ') })), ...(list.length ? {} : { note: '지금 활동 중인 태풍·열대저압부가 없어요(기상청). 지난 태풍은 year 로 찾으세요.' }) };
    }
    if (a.name) return { found: llmTypInfo(await llmTypFind({ name: a.name, year: a.year }, { from: '', to: '' })) };
    const list = await getTyphoonCatalog(a.year); if (!list.length) throw new Error(`${a.year}년 태풍 목록을 못 받았어요(${LLM_TYP_FIRST}년부터 있어요).`);
    const mm = a.month ? `${a.year}-${String(a.month).padStart(2, '0')}` : '', got = mm ? list.filter((w) => llmTypMeets(w, { from: mm + '-01', to: mm + '-31' })) : list;
    return { year: +a.year, ...(mm ? { month: +a.month } : {}), typhoons: got.map(llmTypInfo) };
  },

  async load_typhoon(a) {
    await llmTypReady();
    const s = llmSpan(a), at = a.issued_at ? llmDay(a.issued_at, 'issued_at') : '', cmp = a.compare === true, srcs = Array.isArray(a.sources) && a.sources.length ? a.sources : ['kma'], wants = Array.isArray(a.typhoons) && a.typhoons.length ? a.typhoons : [null];
    for (const x of srcs) if (!LLM_TYP_SRC[x]) throw new Error('모르는 기관이에요: ' + x);
    if (!cmp && (srcs.length > 1 || wants.length > 1)) throw new Error('여러 태풍·여러 기관을 함께 그리려면 compare: true 로 부르세요(태풍 비교 지도).');
    if (at && srcs.some((x) => x !== 'kma')) throw new Error('issued_at(지난 발표)은 기상청 자료만 돼요.');
    const got = [], miss = [];
    for (const x of srcs) for (const w of wants) {
      try {
        const list = await llmTypGet(x, w, s, at);
        for (const t of list) if ((s.from || s.to) && llmInSpan(t.points, s).length < 2) { const ts = llmTimes(t.points); throw new Error(`${t.name}: 그 기간 자료가 없어요. 자료 기간 ${(ts[0] || '').replace('T', ' ')} ~ ${(ts[ts.length - 1] || '').replace('T', ' ')}`); }
        got.push({ x, list });
      } catch (e) { if (!cmp || srcs.length * wants.length === 1) throw e; miss.push(e.message); }
    }
    if (!got.length) throw new Error(miss.join(' / '));
    const moved = llmGoStyle(cmp ? 'typhoonCompare' : 'typhoon');
    pushUndo();
    if (cmp && a.keep !== true && S.typhoon) S.typhoon.compare = [];
    for (const { x, list } of got) if (!applyPickedTyphoon(list, cmp ? list.map((_, i) => i) : 0, LLM_TYP_SRC[x][1])) throw new Error('태풍을 지도에 그리지 못했어요.');
    if (S.typhoon) S.typhoon.r15Buf = got.some((g) => g.x === 'jtwc') ? 150 : 0;
    const T = S.typhoon, bad = llmTypRange(s), one = !cmp && got[0].list[0];
    if (one) {
      T.trackMode = 'full';
      if (one.archive) { const pts = curTyphoonPoints(), lo = typhoonRangeWindow(pts).lo; T.nowIdx = lo; }   // 지나간 길은 전부 '지난 구간'(회색 가는 선)이라 — 보이는 첫 지점부터 또렷하게
    }
    const days = new Set(llmInSpan(llmTypShown(), s).map((p) => typhoonDateKST(p.tmef))).size, every = a.labels || (s.from || s.to || (one && one.archive) || cmp ? (days <= 8 ? 'day' : 'ends') : '');
    if (every) llmTypLabels(every);
    llmTypDone({ fit: true, place: true }); typArriveFx();
    return { ...(moved ? { map_changed: moved } : {}), ...(one && one.llmAt ? { issued_at: one.llmAt } : {}), typhoon: llmTypInfoNow(), labels: cmp ? undefined : labelList().map(llmLabelInfo), ...(bad.length ? { no_data_in_period: bad } : {}), ...(miss.length ? { not_loaded: miss } : {}), texts: llmTexts(), next: '제목·날짜 글자는 자동으로 안 바뀌어요. set_texts 로 이 태풍에 맞게 넣고(숨겨 둔 줄도 글을 주면 보여요 — 예: "태풍 힌남노", "이동 경로"), view_screen 으로 확인하세요.' };
  },

  async edit_typhoon(a) {
    llmNeedTyphoon();
    const cmp = isTyphoonCompare(), s = a.from || a.to ? llmSpan(a) : null, pts = curTyphoonPoints(), T = S.typhoon, LINE = { full: 'full', line: 'line' }, ICON = { image: 'image', number: 'grade', dot: 'dot' };
    // 먼저 다 확인하고(틀리면 아무것도 안 바꿈) 그다음 한 번에
    if (s && !cmp && llmInSpan(pts, s).length < 2) { const ts = llmTimes(pts); throw new Error(`그 기간 자료가 없어요. 자료 기간 ${(ts[0] || '').replace('T', ' ')} ~ ${(ts[ts.length - 1] || '').replace('T', ' ')}`); }
    if (cmp && (a.set_labels || a.now || a.track || a.icon || a.wind)) throw new Error('set_labels·now·track·icon·wind 는 태풍 하나 지도에서만 돼요. 비교 지도는 from·to·labels·places·lines 를 쓰세요.');
    if (!cmp && a.lines) throw new Error('lines 는 태풍 비교 지도에서만 돼요.');
    const now = a.now ? llmTypAt(pts, a.now) : null, labs = (a.set_labels || []).map((l) => ({ ...llmTypAt(pts, l.at), text: l.text, remove: l.remove === true }));
    const color = a.color ? llmColor(a.color) : ''; if (a.color && !color) throw new Error('색을 알 수 없어요: ' + a.color);
    const places = (a.places || []).map((p) => {
      const nm = String(p.name || '').trim(), old = (T.places || []).find((x) => x.name === nm), c = p.color ? llmColor(p.color) : '';
      if (!nm || (p.color && !c)) throw new Error('지명·색을 알 수 없어요: ' + JSON.stringify(p));
      if (p.remove === true) { if (!old) throw new Error('없는 지명이에요: ' + nm); return { old, remove: true }; }
      const ll = Number.isFinite(+p.lon) && Number.isFinite(+p.lat) && p.lon != null ? [+p.lon, +p.lat] : old ? [old.lon, old.lat] : geocodePlace(nm);
      if (!ll) throw new Error(`위치를 모르는 지명이에요: ${nm}. lon·lat(경도·위도)을 함께 주세요.`);
      return { old, nm, ll, c, small: p.small == null ? !old : p.small === true, turn: p.small != null };
    });
    const lines = (a.lines || []).map((l) => {
      const k = llmTypKey(l.name), hit = (T.compare || []).filter((c) => c.id === l.name || c.name === l.name || (k && llmTypKey(c.name).includes(k))), c = l.color ? llmColor(l.color) : '';
      if (hit.length !== 1) throw new Error(`어느 선인지 모르겠어요: ${l.name}. 지금 선: ${(T.compare || []).map((x) => x.name).join(', ')}`);
      if (l.color && !c) throw new Error('색을 알 수 없어요: ' + l.color);
      return { c: hit[0], col: c, l };
    });
    pushUndo();
    let fresh = null;
    if (a.whole === true) llmTypRange({ from: '', to: '' }); else if (s) llmTypRange(s);
    if (a.whole === true || s) { const cur = (T.whichList || [])[T.whichSel || 0]; if (!cmp && !now && cur && cur.archive) T.nowIdx = typhoonRangeWindow(pts).lo; }
    if (now) T.nowIdx = now.i;
    if (LINE[a.track]) T.trackMode = a.track; if (ICON[a.icon]) T.iconMode = ICON[a.icon];
    if (color && !cmp) { T.iconCol = color; T.lineColor = color; }
    if (a.wind) for (const [k, b] of [['strong', 'r15'], ['storm', 'r25'], ['probability', 'r70']]) if (a.wind[k] != null) { (T.bands ||= {})[b] = { ...TYPHOON_BAND_DEF[b], ...(T.bands[b] || {}), off: a.wind[k] ? 0 : 1 }; }
    if (a.labels) llmTypLabels(a.labels);
    else if (labs.length) {
      fresh = new Set();
      for (const l of labs) {
        const old = labelList().find((b) => b.idx === l.i);
        if (l.remove) { if (old) setLabelList(labelList().filter((b) => b !== old)); continue; }
        const b = old || makeTyphoonLabel(l.i, l.p, 'r'); if (l.text != null) { b.txt = String(l.text); delete b.runs; }
        if (!old) { labelList().push(b); fresh.add(b.id); }
      }
    } else if (!s && a.whole !== true) fresh = new Set();
    for (const p of places) {
      if (p.remove) { T.places = T.places.filter((x) => x !== p.old); continue; }
      const o = p.old || { id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1000), name: p.nm };   // 새 지명의 기본 = 부지명(작은 흰 점 + 흰 글씨, 12-25 사용자)
      o.lon = p.ll[0]; o.lat = p.ll[1]; if (!p.old || (p.turn && !!o.sub !== p.small)) typhoonPlaceStyle(o, p.small); if (p.c) o.color = p.c;
      if (!p.old) (T.places ||= []).push(o); if (fresh) fresh.add(o.id);
    }
    for (const { c, col, l } of lines) { if (l.remove === true) { T.compare = T.compare.filter((x) => x !== c); continue; } if (col) c.color = col; if (l.hide != null) c.show = l.hide ? 0 : 1; if (l.label) { c.name = String(l.label); } }
    llmTypDone({ fit: a.fit === true || (a.fit == null && !!(s || a.whole)), place: true, only: a.labels || s || a.whole ? null : fresh });
    return { typhoon: llmTypInfoNow(), ...(cmp ? {} : { labels: labelList().map(llmLabelInfo) }), next: 'view_screen 으로 확인하세요.' };
  },

  zoom_map(a) {
    llmNeedScene();
    if (S.mapLock) throw new Error('지도가 잠겨 있어요. 사용자에게 [지도 잠금]을 풀어 달라고 하세요.');
    const qs = Array.isArray(a.regions) ? a.regions.filter(Boolean) : [], pad = 1.12, isle = new Set(); let r = null, name = '';
    if (a.reset === true) {
      const m = llmHomeMap(); pushUndo();
      if (m) S.map = m; else if (isTyphoon()) setTyphoonDefaultView(llmTypShown()); else if (S.style === 'seoul') setSeoulDefaultView(); else S.map = { ...DEFAULTS().map };
      llmInsetsAway(true); renderAll(); return { zoom: +(+S.map.s).toFixed(3), result: '처음 크기로 돌려놓음' };
    }
    if (qs.length && isTyphoon()) {
      const at = qs.map((q) => { const g = geocodePlace(q); if (!g) throw new Error('위치를 모르는 지명이에요: ' + q); return typhoonXY(g[0], g[1]); }), m = 60 * S.map.s;
      r = { x0: Math.min(...at.map((p) => p[0])) - m, x1: Math.max(...at.map((p) => p[0])) + m, y0: Math.min(...at.map((p) => p[1])) - m, y1: Math.max(...at.map((p) => p[1])) + m }; name = qs.join(', ');
    } else if (qs.length) {
      const zones = llmZones(), ids = new Set(), bad = [];   // 섬 = 상자 안에 따로 그린 곳
      for (const q of qs) { const x = llmResolve(q, zones, []); if (x.ids) x.ids.forEach((i) => ids.add(i)); else bad.push(x.many ? { asked: q, candidates: x.many } : { asked: q, why: '이 지도에 없는 이름이에요' }); }
      if (bad.length) throw new Error('지도를 그대로 뒀어요. ' + JSON.stringify(bad));
      for (const i of ids) for (const v of zoneEls.get(i) || []) if (v.inset) isle.add(v.inset);
      const els = [...ids].flatMap((i) => (zoneEls.get(i) || []).filter((v) => !v.inset).map((v) => zoneRectRoot(v.el)));
      if (!els.length) throw new Error('제주·울릉도처럼 상자 안에 따로 그린 섬이라 지도를 키워도 안 커져요. 특보면 set_scene 으로 warnsea(특보 + 해상) 지도로 바꾼 뒤 다시 하세요.');
      r = { x0: Math.min(...els.map((v) => v.x0)), x1: Math.max(...els.map((v) => v.x1)), y0: Math.min(...els.map((v) => v.y0)), y1: Math.max(...els.map((v) => v.y1)) }; name = qs.join(', ');
    } else if (!(+a.scale > 0)) throw new Error('regions(크게 볼 지역)·scale(지금의 몇 배)·reset 중 하나를 주세요.');
    pushUndo();
    if (r) S.map = llmFitRect(r, pad, 4);
    if (+a.scale > 0) zoomMapAbout(1230, 540, S.map.s * Math.max(0.2, Math.min(5, +a.scale)));
    renderAll(); const hid = llmInsetsAway(false, isle); if (hid) renderAll();
    const loose = labelList().filter((b) => !b.off && b.style !== 'leader').length;
    return { zoom: +(+S.map.s).toFixed(3), ...(name ? { centered_on: name } : {}), ...(hid ? { note: '본토를 가리는 섬 상자는 화면 밖으로 비켜 뒀어요. reset 하면 돌아와요.' } : {}), ...(loose && !isTyphoon() ? { warning: '라벨은 지도와 함께 안 움직여요. 자리가 어긋났으면 edit_labels 로 옮기거나, 지우고(remove) 다시 다세요.' } : {}), next: 'view_screen 으로 확인하세요.' };
  },

  label_values(a) {
    llmNeedLabels();
    if (S.style !== 'sgg' && S.style !== 'sido') throw new Error('시군·시도 지도에 paint_forecast 로 칠한 예보에만 달 수 있어요. 생활기상·미세먼지는 load_air 의 labels 를 쓰세요.');
    const V = llmValues(), ids = [...zoneEls.keys()], zones = llmZones(), skip = [], list = [], F = fills(); if (!V || !Object.keys(F).length) throw new Error('칠한 예보가 없어요. paint_forecast 로 먼저 칠하세요.');
    const qs = Array.isArray(a.regions) && a.regions.length ? a.regions : S.style === 'sido' ? ids : LLM_CITIES;
    for (const q of qs) {
      const big = ids.find((i) => i === `${q}/${q}` || i === q || i === `${q}/${q}시`), r = big ? { ids: [big] } : llmResolve(q, zones, []);
      if (r.ids && r.ids.length > 1 && S.style === 'sgg' && !LLM_METRO.has(llmCityName(q)) && r.ids.every((i) => String(i).split('/')[0] === String(r.ids[0]).split('/')[0])) {   // '강원' = 그 도의 시군 모두
        for (const i of r.ids) { const v = V.of([i]); if (v && !list.some((x) => x.ids[0] === i)) list.push({ ids: [i], name: llmCityName(i), ...v }); }
        continue;
      }
      if (!r.ids || (r.ids.length !== 1 && !LLM_METRO.has(llmCityName(q)))) { skip.push(r.many || r.ids ? { asked: q, why: '한 곳만 골라 주세요', candidates: (r.many || r.ids).slice(0, 12) } : { asked: q, why: '이 지도에 없는 이름이에요' }); continue; }
      const v = V.of(r.ids); if (!v) { skip.push({ asked: q, why: '그곳은 값이 없거나, 예보를 칠한 뒤 색이 바뀌었어요' }); continue; }
      list.push({ ids: r.ids, name: llmCityName(q), ...v });
    }
    if (!list.length) throw new Error('숫자를 달지 않았어요. ' + JSON.stringify(skip.slice(0, 5)) + ' — paint_forecast 로 다시 칠한 뒤 바로 부르세요.');
    if (list.length > 40) throw new Error('라벨이 너무 많아요(40개까지).');
    llmShortNames(list, ids);
    pushUndo();
    S.labels = S.labels.filter((b) => b.bul !== 'val');   // 앞서 단 도시 숫자는 새것으로. bul 표시 = 다른 예보를 칠하면 앱이 함께 지운다(taClearBul·통보문), data 표시 = 다른 지도로 가면 맡겨 뒀다 돌아오면 다시(dataLabelsSwap)
    const size = a.size == null ? (list.length <= 12 ? 30 : 26) : Math.max(12, Math.min(120, Math.round(+a.size) || 30)), made = list.map((v) => {
      const cs = v.ids.map(dataZoneCenter).filter(Boolean), c = cs.length ? { x: Math.round(llmMean(cs.map((p) => p.x))), y: Math.round(llmMean(cs.map((p) => p.y))) } : { x: 960, y: 540 }, b = newLabel({ title: v.name, txt: v.txt, size, padX: 12, padY: 7, titleRatio: 0.72, x: c.x, y: c.y, fill: v.fill, txtCol: dataLabelTxtCol(v.fill), bul: 'val', data: S.style });
      S.labels.push(b); return { b, ids: v.ids, home: [c.x, c.y] };
    });
    renderLabels(); labelAutoPlace(made, []); renderLabels(); llmAnimNew(); refreshPanel(); renderSel();
    return { values: V.name, added: made.map((v) => llmLabelInfo(v.b)), ...(skip.length ? { not_labeled: skip } : {}), next: 'view_screen 으로 확인하세요.' };
  },

  filter_warnings(a) {
    llmNeedScene();
    if (S.style !== 'warn' && S.style !== 'warnsea') throw new Error('특보 지도가 아니에요. load_warnings 로 먼저 불러오세요.');
    if (!wrnRows.length) throw new Error('불러온 특보가 없어요. load_warnings 로 먼저 불러오세요.');
    const keys = [...new Set(wrnRows.map(wrnKeyOf))], label = (k) => k.replace('|', ' '), find = (q) => {
      const n = llmNorm(q), hit = keys.filter((k) => { const t = llmNorm(label(k)); return t === n || t.startsWith(n) || (/특보$/.test(n) && !/예비/.test(n) && t.startsWith(n.replace(/특보$/, '')) && !/예비/.test(t)) || (n === '예비특보' && /예비/.test(t)); });
      if (!hit.length) throw new Error(`불러온 특보에 없는 이름이에요: ${q}. 지금: ${keys.map(label).join(', ')}`); return hit;
    };
    const only = a.only ? new Set(a.only.flatMap(find)) : null, show = new Set((a.show || []).flatMap(find)), hide = new Set((a.hide || []).flatMap(find));
    if (!only && !show.size && !hide.size) throw new Error('only·show·hide 중 하나를 주세요. 지금 특보: ' + keys.map(label).join(', '));
    pushUndo();
    S.wrnOff = { ...(S.wrnOff || {}) };
    for (const k of keys) { if (only) S.wrnOff[k] = only.has(k) ? 0 : 1; if (show.has(k)) S.wrnOff[k] = 0; if (hide.has(k)) S.wrnOff[k] = 1; }
    buildWrnList(); paintWrn(); renderLegend(); wrnRefreshResult();
    return { warnings: llmWarnList(), note: '이 고르기는 다음에 특보를 다시 불러와도 그대로예요.' };
  },

  set_look(a) {
    llmNeedScene();
    if (a.mode == null && a.legend == null && a.legend_layout == null) throw new Error('mode·legend·legend_layout 중 하나를 주세요.');
    if (a.legend === false && S.style === 'typhoon') throw new Error('태풍 지도의 범례는 늘 보여요. 사용자가 앱의 [범례]에서 항목을 끌 수 있어요.');
    if (a.mode && (a.mode === 'light') !== !!S.cgLight) {
      const old = JSON.parse(JSON.stringify({ map: S.map, insets: S.insets, on: S.legend && S.legend.on, horiz: S.legend && S.legend.horiz }));
      setCgMode(a.mode === 'light');
      S.map = old.map; if (old.insets) S.insets = old.insets;   // 지도 크기도 지금 것(라벨 자리도 그대로 맞는다) — 제목 글자는 setCgMode 가 지킨다
      if (S.legend) { S.legend.on = old.on; S.legend.horiz = old.horiz; }
      renderAll(); syncPanelFromState();
    }
    if (a.legend != null || a.legend_layout) {
      pushUndo(); const g = (S.legend ||= { items: [] });
      if (a.legend != null) { g.on = a.legend ? 1 : 0; if (a.legend) ensureLegendInVfPanel(); }
      if (a.legend_layout) g.horiz = a.legend_layout === 'horizontal' ? 1 : 0;
      syncPanelFromState(); renderVfBar(); renderLegend();
    }
    return { mode: S.cgLight ? 'light' : 'dark', legend: !!(S.legend && S.legend.on), legend_layout: S.legend && S.legend.horiz ? 'horizontal' : 'vertical', texts: llmTexts(), next: 'view_screen 으로 확인하세요.' };
  },
});
LLM_READ.add('find_typhoons');
// 라벨 이름 앞의 도 이름('강원 춘천') 떼기 — 같은 이름이 다른 도에도 있으면(고성·광주) 그 도 것만 달 때만
function llmShortNames(list, ids) {
  const sido = (x) => String(x.ids[0]).split('/')[0], one = new Set(list.map(sido)).size === 1;
  const short = list.map((x) => (x.name.startsWith(sido(x) + ' ') ? x.name.slice(sido(x).length + 1).trim() : x.name));
  list.forEach((x, i) => { if (short[i] && short[i] !== x.name && short.filter((t) => t === short[i]).length === 1 && (one || ids.filter((d) => llmCityName(d) === short[i]).length < 2)) x.name = short[i]; });
}
const llmCityName = (q) => { const t = String(q).split('/').pop().trim(); return t.length > 2 ? t.replace(/(특별자치시|특별시|광역시|시|군)$/, '') : t; };
