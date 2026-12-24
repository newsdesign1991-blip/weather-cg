/* [모듈] js/llm-anim.js — AI 명령 셋째 묶음(js/llm-link.js LLM_CMDS 에 더함): 애니메이션 — 지역 색이 순서대로 바뀌기(animate_colors), 자동 구성·재생·빠르기·지우기(set_animation), 시각별 화면(view_screen 의 times) */
'use strict';

// ===================== 애니메이션(12-24) =====================
// 사용자 의뢰 예: '송파 강남 서초 → 강동 동작 성동 … → 영등포 양천, 옅은 빨강에서 파란색으로 번지듯이, 나머지는 빨간색'
const llmTlOpen = () => !!$('#timeline')?.classList.contains('on');
const llmSec = (v) => Math.round(v * 100) / 100;
const llmFq = (t) => { const f = +anim().fps || 29.97; return +(Math.round(t * f + 1e-6) / f).toFixed(4); };   // 프레임 경계로
// 지금 애니메이션 한눈에 — get_status·명령 답
function llmAnimInfo() {
  const A = anim(), live = new Set([...chgPlan().values()].flatMap((l) => l.map((x) => x[0])));
  if (!A.tracks.length && !camKeys().length) return null;
  const chg = A.tracks.filter((x) => live.has(x)).map((x) => ({ regions: x.sets.map((g) => g.name), from: x.from || '바탕', to: x.to, effect: x.fx, start: llmSec(x.start), end: llmSec(x.start + x.len) }));
  return { duration: A.dur, tracks: A.tracks.length, ...(chg.length ? { color_changes: chg } : {}) };
}
// 만든 뒤 화면·타임라인을 맞춘다 — 타임라인이 열려 있으면 처음 장면으로
function llmAnimShow() { tlHeadT = 0; if (llmTlOpen()) { buildTimeline(); tlRefreshPreview(); } }
// 색 바뀌기를 만든 뒤 더한 라벨·칠에도 타이밍을 준다(안 주면 처음부터 떠 있다)
function llmAnimNew() {
  if (!chgPlan().size) return;
  const A = anim(); for (const d of autoTrackPlan().tracks) if (!A.tracks.some((x) => x.kind === d.kind && chgUp(x.key) === chgUp(d.key))) A.tracks.push(d);
  if (llmTlOpen()) buildTimeline();
}
// 여러 시각의 장면 — 한 장이면 그대로, 여럿이면 시각을 적은 바둑판 한 장. 끝나면 보던 화면으로
async function llmAnimFrames(times, w) {
  if (!hasAnim()) throw new Error('애니메이션이 아직 없어요. animate_colors 나 set_animation(auto) 로 먼저 만드세요.');
  const dur = +anim().dur || 6, ts = times.slice(0, 6).map((v) => Math.max(0, Math.min(dur, +v || 0))), n = ts.length, cols = n === 1 ? 1 : n <= 4 ? 2 : 3, was = animT, got = [];
  animStop(); animFastOff();
  // 화면 복제는 previewPng 의 첫 기다림 전에 끝난다 → 장면마다 그려 놓고 그림 만들기는 한꺼번에
  brushFinalize();
  try { for (const t of ts) { renderAnimFrame(t); got.push(previewPng(n === 1 ? w : Math.max(480, Math.round(w / cols)))); } } finally { if (was == null) animOff(); else animSeek(was); }
  const pics = await Promise.all(got);
  const text = `애니메이션 ${ts.map((t) => llmSec(t) + '초').join(' · ')} 장면(전체 ${dur}초)`;
  if (n === 1) return { blob: pics[0], text };
  const ims = await Promise.all(pics.map((b) => createImageBitmap(b))), W = ims[0].width, H = ims[0].height, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W * cols + 8 * (cols - 1); c.height = (H + 8) * Math.ceil(n / cols) - 8; g.fillStyle = '#C8D0D8'; g.fillRect(0, 0, c.width, c.height);
  ims.forEach((im, i) => { const x = (i % cols) * (W + 8), y = Math.floor(i / cols) * (H + 8); g.drawImage(im, x, y); g.fillStyle = '#191F28'; g.fillRect(x, y, 92, 30); g.fillStyle = '#FFFFFF'; g.font = '600 18px sans-serif'; g.fillText(llmSec(ts[i]) + '초', x + 12, y + 21); });
  return { blob: await new Promise((r) => c.toBlob(r, 'image/png')), text: text + ' — 왼쪽 위부터 차례로' };
}

Object.assign(LLM_CMDS, {
  animate_colors(a) {
    llmNeedScene(); if (isTyphoon()) throw new Error('태풍 지도에는 칠하는 지역이 없어요. 태풍 움직임은 set_animation 의 auto 로 만드세요.');
    const zones = llmZones(), zoneOf = new Map(zones.map((z) => [z.id, z])), F = fills(), was = chgBaseFills(), stripes = wrnOverlapPlan(), bad = [], jobs = [], now = new Map(), none = /^(없음|none|바탕|바탕색|기본|기본색|안칠한곳)$/i;
    const color = (v) => { if (none.test(String(v).replace(/\s/g, ''))) return null; const c = llmColor(v); if (!c) throw new Error(`색을 알 수 없어요: ${v} — '#RRGGBB' 나 색 이름('옅은 빨강'도 됨)으로 주세요. 아무것도 바꾸지 않았어요.`); return c; };
    const num = (v, d, lo, hi) => (v == null || !isFinite(+v) ? d : Math.max(lo, Math.min(hi, +v))), steps = Array.isArray(a.steps) ? a.steps : [];
    steps.forEach((s, n) => {
      const fx = (s.effect || a.effect) === 'spread' ? 'spread' : 'fade', by = new Map(), seen = new Set(), toV = s.to ?? a.to, fromV = s.from ?? a.from, toC = toV == null ? null : color(toV), fromC = fromV == null ? undefined : color(fromV);
      if (toV != null && !toC) throw new Error("to 는 색이어야 해요. '없음'은 from 에만 쓸 수 있어요.");
      for (const q of s.regions || []) {
        const r = llmResolve(q, zones, []), ids = (r.ids || []).filter((id) => !zoneOf.get(id).sea && !stripes[id] && !seen.has(id));
        if (!r.ids) { bad.push(r.many ? { asked: q, why: '여러 곳이에요 — 하나를 골라 다시', candidates: r.many } : { asked: q, why: '이 지도에 없는 이름이에요 — find_regions 로 찾아보세요' }); continue; }
        if (!ids.length) { if (!r.ids.every((id) => seen.has(id))) bad.push({ asked: q, why: '바다와 특보가 겹쳐 빗금인 곳은 색 바뀌기를 못 해요' }); continue; }
        ids.forEach((id) => seen.add(id));
        const name = / 전체$/.test(r.name) ? r.name.replace(/ 전체$/, '') : r.ids.length === 1 ? zoneOf.get(r.ids[0]).zone : String(q).trim(), to = toC || (F[ids[0]] ? llmMainColor(ids.filter((id) => F[id]), F).color : null);
        if (!to) throw new Error(`${q}: 무슨 색으로 바뀔지 to 를 주세요. 아무것도 바꾸지 않았어요.`);
        const part = new Map(); for (const id of ids) { const c = now.has(id) ? now.get(id) : fromC !== undefined ? fromC : was[id] && chgUp(was[id]) !== chgUp(to) ? chgUp(was[id]) : null, k = (c || '') + '|' + to; if (!part.has(k)) part.set(k, { from: c, to, ids: [] }); part.get(k).ids.push(id); now.set(id, chgUp(to)); }   // 앞 step 에서 이미 바뀐 곳은 그 색에서 이어서
        for (const [k, v] of part) { if (!by.has(k)) by.set(k, { from: v.from, to: v.to, sets: [] }); by.get(k).sets.push({ name, ids: v.ids }); }
      }
      if (by.size) jobs.push({ n, fx, parts: [...by.values()], start: s.start == null ? null : num(s.start, 0, 0, 120), together: s.with_previous === true, len: num(s.length ?? a.length, fx === 'spread' ? 1.4 : 0.8, 0.1, 30) });
    });
    if (bad.length) throw new Error('아무것도 바꾸지 않았어요. ' + JSON.stringify(bad));
    if (!jobs.length) throw new Error('steps 에 색이 바뀔 지역을 순서대로 주세요.');
    const rest = a.rest_color == null ? null : color(a.rest_color), A = anim(), gap = num(a.gap, 0.3, 0, 30);
    const tuned = A.tracks.length ? animTouchedCount(autoTrackPlan()) : 0;
    pushUndo();
    const mine = new Set(jobs.flatMap((j) => j.parts.flatMap((p) => p.sets.flatMap((g) => g.ids)))), chg = [], label = new Map();
    if (a.rest_color != null) for (const z of zones) if (!z.sea && !mine.has(z.id)) { if (rest) F[z.id] = rest; else delete F[z.id]; }
    for (const j of jobs) for (const p of j.parts) {
      for (const g of p.sets) { for (const id of g.ids) F[id] = p.to; label.set(chgKey(g.name), p.to); }
      chg.push({ id: 'k' + seq++, kind: 'chg', key: 'c' + seq++, style: S.style, from: p.from, to: p.to, fx: j.fx, sets: p.sets, start: 0, len: j.len, j });
    }
    for (const b of S.labels) { const to = [b.title, b.txt].map((t) => label.get(chgKey(t))).find(Boolean); if (to && chgUp(b.fill) !== chgUp(to)) { b.fill = to; b.txtCol = llmInk(to); } }   // 달아 둔 이름표도 새 색으로
    A.tracks = A.tracks.filter((x) => x.kind !== 'chg' || x.style !== S.style).concat(chg);
    // 앞 색·나머지 칠이 다 들어온 뒤부터 차례로
    const first = autoTrackPlan().tracks.filter((x) => x.kind === 'fill' || x.kind === 'brush').map((x) => x.start + x.len);
    let at = first.length ? Math.max(...first) + 0.4 : animStart(), prev = at;
    for (const j of jobs) { const s = j.start != null ? j.start : j.together ? prev : at; prev = s; at = Math.max(at, s + j.len + gap); for (const x of chg) if (x.j === j) { x.start = llmFq(s); x.len = +(llmFq(s + j.len) - llmFq(s)).toFixed(4); } }
    for (const x of chg) delete x.j;
    const plan = autoTrackPlan(); A.tracks = plan.tracks; A.dur = Math.max(plan.dur, Math.ceil((Math.max(...chg.map((x) => x.start + x.len)) + 1.5) * 2) / 2);
    renderFills(); renderLabels(); renderLegend(); refreshPanel(); llmAnimShow();
    return { ...llmAnimInfo(), ...(tuned ? { note: `손으로 맞춘 타이밍 ${tuned}개는 새로 잡았어요(undo 로 돌아가요).` } : {}), ...(taGridShown() ? { warning: '5km 격자 그림이 칠 위에 덮여 있어 색 바뀜이 안 보여요. paint_regions 의 hide_grid 로 숨기세요.' } : {}),
      next: 'view_screen 의 times 로 바뀌는 중간 장면을 확인하고, set_animation(play) 로 사용자에게 보여 주세요. 이름표가 필요하면 label_regions — 그 지역이 바뀔 때 같이 나와요.' };
  },

  set_animation(a) {
    llmNeedScene(); const A = anim(), k = +a.speed;
    if (a.action === 'clear') { if (!A.tracks.length && !camKeys().length) throw new Error('지울 애니메이션이 없어요.'); pushUndo(); A.tracks = []; A.cam = { keys: [] }; A.dur = 6; llmAnimShow(); return { result: '애니메이션을 모두 지웠어요. 칠과 라벨은 그대로예요.' }; }
    if (a.action === 'stop') return { result: '멈췄어요.' };   // 멈추는 일은 llmRun 이 명령 앞에 이미 했다
    const plan = a.action === 'auto' || (a.action === 'play' && !hasAnim()) || (isTyphoon() && !A.tracks.length) ? autoTrackPlan() : null, edits = plan || a.speed != null || a.duration != null;
    if (plan && !plan.tracks.length) throw new Error('칠한 색도 라벨도 없어요. 먼저 지도를 칠하세요.');
    if (a.speed != null && !(k > 0)) throw new Error('speed 는 0보다 큰 수로 주세요(0.5 = 두 배 느리게, 2 = 두 배 빠르게).');
    if (edits) pushUndo();
    if (plan) { A.tracks = plan.tracks; A.dur = plan.dur; if (isTyphoon()) ensureTyphoonKeys(typhoonTrack()); }
    if (a.speed != null) {   // 첫 움직임 앞의 멈춤은 그대로, 그 뒤만 늘이고 줄인다
      const m = 1 / Math.max(0.1, Math.min(10, k)), t0 = Math.min(...A.tracks.map((x) => +x.start || 0), ...camKeys().map((x) => +x.t || 0)), mv = (t) => llmFq(t0 + (t - t0) * m), hold = A.dur - llmAnimEnd();
      for (const x of A.tracks) { const e = mv(x.start + x.len); x.start = mv(x.start); x.len = +Math.max(0.05, e - x.start).toFixed(4); if (x.kind === 'typhoon') { x.ps = mv(x.ps); x.pe = mv(x.pe); for (const v of Object.values(x.lab || {})) { v.s = mv(v.s); v.e = mv(v.e); } } }
      for (const c of camKeys()) c.t = mv(c.t);
      A.dur = Math.ceil((llmAnimEnd() + Math.max(0.5, hold)) * 2) / 2;
    }
    if (a.duration != null) A.dur = Math.max(1, Math.min(120, llmSec(+a.duration) || A.dur));
    llmAnimShow();
    const cut = llmAnimEnd() > A.dur + 0.02 ? { warning: `움직임이 ${llmSec(llmAnimEnd())}초에 끝나는데 전체 길이가 ${A.dur}초라 뒤가 잘려요.` } : {};
    if (a.action !== 'play') return { ...llmAnimInfo(), ...cut, next: 'view_screen 의 times 로 장면을 확인하거나, play 로 앱에서 재생하세요.' };
    if (!llmTlOpen()) $('#tlToggle').click();
    tlHeadT = 0; animPlay();
    return { result: '앱에서 처음부터 재생하고 있어요.', ...llmAnimInfo(), ...cut, note: '영상 파일로 저장하려면 사용자가 앱 위쪽의 [영상으로 렌더]를 누르면 돼요.' };
  },
});
const llmAnimEnd = () => Math.max(0, ...anim().tracks.map((x) => (+x.start || 0) + (+x.len || 0)), ...camKeys().map((x) => +x.t || 0));
