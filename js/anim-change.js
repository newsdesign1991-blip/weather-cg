/* [모듈] js/anim-change.js — 색 바뀌기 애니메이션(12-24): 지역 묶음이 순서대로 앞 색 → 뒤 색(서서히·가운데에서 번짐). 화면(js/anim.js)·타임라인(js/timeline-plan.js)·AE(js/ae-export.js)가 같이 쓴다 */
'use strict';

// ===================== 색 바뀌기(12-24) =====================
// 트랙 { id, kind:'chg', key, style, from:'#…'|null, to:'#…', fx:'fade'|'spread', sets:[{ name, ids:[구역…] }…], start, len }
//  · 멈춘 화면(S.fills)은 늘 '마지막 색'이다 — 애니메이션은 작업 내용을 안 바꾼다는 원칙 그대로.
//  · 바뀌기 전 색(from)은 그 색의 칠 트랙을 따라 처음에 같이 들어온다. null = 칠하지 않은 바탕에서 바로 나온다.
//  · 같은 구역이 여러 번 바뀌면 트랙 목록 순서대로(막대를 끌어도 순서는 그대로) — 앞에서 바뀐 색이 다음의 앞 색.
//  · 사용자가 그 구역을 다른 색으로 다시 칠하거나 지우면 그 구역은 빠진다(칠한 것이 이긴다).
const chgUp = (c) => String(c || '').toUpperCase();
// 지금 지도에서 살아 있는 것 — 구역 id → [[트랙, 묶음 번호]…]
function chgPlan(tracks) {
  const out = new Map(); if (isTyphoon()) return out;
  const list = (tracks || anim().tracks).filter((x) => x.kind === 'chg' && x.style === S.style); if (!list.length) return out;
  const F = fills();
  for (const tr of list) (tr.sets || []).forEach((g, i) => { for (const id of g.ids) { if (!out.has(id)) out.set(id, []); out.get(id).push([tr, i]); } });
  for (const [id, l] of out) if (!F[id] || chgUp(F[id]) !== chgUp(l[l.length - 1][0].to)) out.delete(id);
  return out;
}
// 바뀌기 전 칠(구역 → 색) — 처음에 들어올 색. 바탕에서 나오는 구역은 뺀다
function chgBaseFills(tracks) {
  const F = fills(), P = chgPlan(tracks); if (!P.size) return F;
  const o = { ...F }; for (const [id, l] of P) { const c = l[0][0].from; if (c) o[id] = c; else delete o[id]; }
  return o;
}
const chgIds = (tr, plan) => new Set([...plan].filter(([, l]) => l.some((x) => x[0] === tr)).map(([id]) => id));   // 그 트랙이 지금 바꾸는 구역
const chgName = (tr) => (tr.sets || []).map((g) => g.name).join('·');
// t초의 그 구역 색(또는 번짐 무늬). l = chgPlan 한 줄, colProg = 칠 트랙 진행도(색 대문자 → 0~1)
function chgFillAt(l, t, colProg) {
  const from = l[0][0].from, p0 = from ? colProg[chgUp(from)] : 0;
  let col = !from ? S.base : p0 === undefined ? from : mixHex(S.base, from, p0);
  for (const [tr, i] of l) {
    const p = (tr.fx === 'spread' ? easeSpread : easeOut)(trackProg(tr, t)); if (p <= 0) continue;
    if (p >= 0.999) col = tr.to; else if (tr.fx === 'spread') return chgSpread(tr, i, col, p); else col = mixHex(col, tr.to, p);
  }
  return col;
}
// 번짐 — 묶음(구 하나)의 가운데에서 새 색이 물감처럼 퍼진다. 구역(동) 여러 개가 같은 무늬를 써서 한 덩어리로 이어진다. 좌표 = 지도 안 좌표
const easeSpread = cubicBezier(0.3, 0.2, 0.5, 1);   // 공통 곡선은 처음 0.3초에 거의 다 퍼져 번지는 것이 안 보인다 — 고르게 퍼지고 끝만 부드럽게
const CHG_SOFT = 0.5, _chgGeo = new WeakMap();   // 번지는 가장자리의 부드러움(반지름의 몇 배)
function chgGeo(tr, i) {
  let a = _chgGeo.get(tr); if (!a) _chgGeo.set(tr, a = []);
  if (a[i]) return a[i];
  const bs = tr.sets[i].ids.map((id) => zoneEls.get(id)).filter((v) => v && v[0]).map((v) => v[0].el.getBBox()).filter((b) => b.width && b.height);
  if (!bs.length) return null;
  let x = 0, y = 0, w = 0; for (const b of bs) { const m = b.width * b.height; x += (b.x + b.width / 2) * m; y += (b.y + b.height / 2) * m; w += m; }
  x /= w; y /= w;
  const R = Math.max(...bs.map((b) => Math.hypot(Math.max(x - b.x, b.x + b.width - x), Math.max(y - b.y, b.y + b.height - y))));
  return (a[i] = { x, y, R: R * 0.9 });   // 네모 모서리까지 닿을 일은 드물다 — 끝에서 멈춘 듯 보이지 않게 조금 줄인다
}
function chgSpread(tr, i, col, p) {
  const g = chgGeo(tr, i); if (!g) return mixHex(col, tr.to, p);
  const id = `chgG_${tr.id}_${i}_${chgUp(col).slice(1)}`, soft = g.R * CHG_SOFT, r1 = p * (g.R + soft);   // r1 = 번짐이 닿은 끝
  const at = (d) => mixHex(col, tr.to, clamp01((r1 - d) / soft));
  let n = document.getElementById(id);
  if (!n) { n = el('radialGradient', { id, class: 'chgG', gradientUnits: 'userSpaceOnUse', cx: g.x.toFixed(2), cy: g.y.toFixed(2), r: g.R.toFixed(2) }); for (let k = 0; k < 4; k++) n.append(el('stop', {})); svg.querySelector('defs').append(n); }
  [0, clamp01((r1 - soft) / g.R), clamp01(r1 / g.R), 1].forEach((o, k) => { const s = n.children[k]; s.setAttribute('offset', o.toFixed(4)); s.setAttribute('stop-color', at(o * g.R)); });
  return `url(#${id})`;
}
function chgOff() { for (const n of document.querySelectorAll('radialGradient.chgG')) n.remove(); }
const chgKey = (s) => String(s || '').split('\n')[0].replace(/\s|전체$/g, '').replace(/(특별자치시|특별시|광역시|시|군|구)$/, '');   // '강남구'·'강남' 같은 이름으로
// 라벨 글과 같은 이름의 지역이 바뀌는 시각 — 라벨은 그 지역 색이 바뀔 때 함께 나온다. 이름이 안 맞으면 같은 색으로 바뀌는 첫 시각, 없으면 null
function chgLabelStart(b, tracks) {
  const live = new Set([...chgPlan(tracks).values()].flatMap((l) => l.map((x) => x[0]))), list = (tracks || anim().tracks).filter((x) => live.has(x));
  const names = [b.title, b.txt].map(chgKey).filter(Boolean), hit = list.find((tr) => tr.sets.some((g) => names.includes(chgKey(g.name)))) || list.find((tr) => chgUp(tr.to) === chgUp(b.fill));
  return hit ? hit.start : null;
}
// 색을 한꺼번에 바꾸는 기능(통보문 색·단계 색·계열 바꾸기)이 부른다 — conv(색) → 새 색
function chgRecolor(conv) { for (const tr of anim().tracks) if (tr.kind === 'chg') { if (tr.from) tr.from = chgUp(conv(tr.from)); tr.to = chgUp(conv(tr.to)); } }
