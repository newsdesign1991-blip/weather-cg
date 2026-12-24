/* [모듈] js/anim-change.js — 색 바뀌기 애니메이션(12-24): 지역 묶음이 순서대로 앞 색 → 뒤 색(1초 동안 서서히). 화면(js/anim.js)·타임라인(js/timeline-plan.js)·AE(js/ae-export.js)가 같이 쓴다 */
'use strict';

// ===================== 색 바뀌기(12-24) =====================
// 트랙 { id, kind:'chg', key, style, from:'#…'|null, to:'#…', sets:[{ name, ids:[구역…] }…], start, len }
//  · 멈춘 화면(S.fills)은 늘 '마지막 색'이다 — 애니메이션은 작업 내용을 안 바꾼다는 원칙 그대로.
//  · 바뀌기 전 색(from)은 그 색의 칠 트랙을 따라 처음에 같이 들어온다. null = 칠하지 않은 바탕에서 바로 나온다.
//  · 같은 구역이 여러 번 바뀌면 트랙 목록 순서대로(막대를 끌어도 순서는 그대로) — 앞에서 바뀐 색이 다음의 앞 색.
//  · 사용자가 그 구역을 다른 색으로 다시 칠하거나 지우면 그 구역은 빠진다(칠한 것이 이긴다).
//  · 바뀌는 방식은 서서히 하나뿐이다 — 가운데에서 번지는 방식은 넣었다가 뺐다(12-24 사용자 '번지는 거 좀 어색함, opacity 1초로 서서히').
const CHG_LEN = 1;   // 바뀌는 데 걸리는 시간(초) 기본
const EASE_CHG = [0.3333, 0, 0.6667, 1];
const easeChg = cubicBezier(...EASE_CHG);   // AE 의 Easy Ease 와 같은 곡선 — 공통 곡선(easeOut)은 0.3초에 절반이 바뀌어 '서서히'가 안 된다
const chgUp = (c) => String(c || '').toUpperCase();
// 지금 지도에서 살아 있는 것 — 구역 id → [트랙…]
function chgPlan(tracks) {
  const out = new Map(); if (isTyphoon()) return out;
  const list = (tracks || anim().tracks).filter((x) => x.kind === 'chg' && x.style === S.style); if (!list.length) return out;
  const F = fills();
  for (const tr of list) for (const g of tr.sets || []) for (const id of g.ids) { if (!out.has(id)) out.set(id, []); out.get(id).push(tr); }
  for (const [id, l] of out) if (!F[id] || chgUp(F[id]) !== chgUp(l[l.length - 1].to)) out.delete(id);
  return out;
}
// 바뀌기 전 칠(구역 → 색) — 처음에 들어올 색. 바탕에서 나오는 구역은 뺀다
function chgBaseFills(tracks) {
  const F = fills(), P = chgPlan(tracks); if (!P.size) return F;
  const o = { ...F }; for (const [id, l] of P) { const c = l[0].from; if (c) o[id] = c; else delete o[id]; }
  return o;
}
const chgIds = (tr, plan) => new Set([...plan].filter(([, l]) => l.includes(tr)).map(([id]) => id));   // 그 트랙이 지금 바꾸는 구역
const chgName = (tr) => (tr.sets || []).map((g) => g.name).join('·');
// t초의 그 구역 색. l = chgPlan 한 줄, colProg = 칠 트랙 진행도(색 대문자 → 0~1)
function chgFillAt(l, t, colProg) {
  const from = l[0].from, p0 = from ? colProg[chgUp(from)] : 0;
  let col = !from ? S.base : p0 === undefined ? from : mixHex(S.base, from, p0);
  for (const tr of l) { const p = easeChg(trackProg(tr, t)); if (p > 0) col = p >= 0.999 ? tr.to : mixHex(col, tr.to, p); }
  return col;
}
const chgKey = (s) => String(s || '').split('\n')[0].replace(/\s|전체$/g, '').replace(/(특별자치시|특별시|광역시|시|군|구)$/, '');   // '강남구'·'강남' 같은 이름으로
// 라벨 글과 같은 이름의 지역이 바뀌는 시각 — 라벨은 그 지역 색이 바뀔 때 함께 나온다. 이름이 안 맞으면 같은 색으로 바뀌는 첫 시각, 없으면 null
function chgLabelStart(b, tracks) {
  const live = new Set([...chgPlan(tracks).values()].flat()), list = (tracks || anim().tracks).filter((x) => live.has(x));
  const names = [b.title, b.txt].map(chgKey).filter(Boolean), hit = list.find((tr) => tr.sets.some((g) => names.includes(chgKey(g.name)))) || list.find((tr) => chgUp(tr.to) === chgUp(b.fill));
  return hit ? hit.start : null;
}
// 색을 한꺼번에 바꾸는 기능(통보문 색·단계 색·계열 바꾸기)이 부른다 — conv(색) → 새 색
function chgRecolor(conv) { for (const tr of anim().tracks) if (tr.kind === 'chg') { if (tr.from) tr.from = chgUp(conv(tr.from)); tr.to = chgUp(conv(tr.to)); } }
