/* [모듈] js/temp-load.js — 기온으로 색칠(11-18): 단기예보 육상(fct_afs_dl)의 도시별 기온을 헬퍼로 받아 내일·모레 아침 최저·낮 최고를 기상청 예보 해설 기온 분포도 색(1℃)으로 시군에 칠한다 */
'use strict';

// ===================== 기온 불러오기 =====================
// 사용자(11-18): 날씨누리 '예보 해설'(weather.go.kr/w/forecast/commentary.do)의 '내일~모레 예상 기온 분포도'를 지도에 반영.
// 해설 지도는 그림 한 장(강수 18칸 + 기온 4칸, 칸당 230px 안팎)이라 읽지 않고, 같은 단기예보의 도시별 기온(TA)을 쓴다 —
// 응답 줄의 발효시각 00시(오전) = 아침 최저, 12시(오후) = 낮 최고. 203개 도시 중 우리 지도에 이어지는 165개(FCT_ZONES.city).
// 인증키·주소는 특보·예보와 같은 apiKey()·apiUrl('fctLand') — 브라우저는 CORS 로 막혀 내장 헬퍼 /api/kma 로 받는다(특보 불러오기와 같은 길).

// 해설 지도 색상표 그대로(2026-11-18 fax_wcmt_…_1.png 의 [색상표] 칸에서 뽑음) — -10℃ … 20℃, 1℃ 한 칸.
// 범위 밖은 끝 색(-10 아래 = -10 색, 20 위 = 20 색). 여름 낮 최고처럼 20℃를 넘는 날은 해설 지도도 색상표가 다를 수 있다(확인 안 함).
const TA_KMA_MIN = -10;
const TA_KMA = [
  '#F1F1F1', '#DD91FE', '#C23FFF', '#AD07FF', '#9200E4', '#7F00BF',   // -10 … -5
  '#B7B1DF', '#8788CA', '#4D4FB2', '#1F219D', '#000390',              // -4 … 0
  '#8ED2F9', '#4FC7FF', '#12AFFF', '#028EDE', '#0077B3',              // 1 … 5
  '#69FC69', '#1EF31E', '#00D500', '#08A708', '#028102',              // 6 … 10
  '#FAEA7D', '#FFDC1F', '#FAD010', '#E1BC0A', '#CDAC05',              // 11 … 15
  '#F79084', '#F74848', '#EF1313', '#D60404', '#BF0202',              // 16 … 20
];
const TA_KMA_MAX = TA_KMA_MIN + TA_KMA.length - 1;
function taKmaColor(v) { return TA_KMA[Math.max(0, Math.min(TA_KMA.length - 1, Math.round(v) - TA_KMA_MIN))]; }

// 'YYYYMMDD' 두 날짜의 날 수 차이(b − a)
const taDayDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8)) - Date.UTC(+a.slice(0, 4), +a.slice(4, 6) - 1, +a.slice(6, 8))) / 864e5);
const TA_REL = ['오늘', '내일', '모레', '글피'];
const taVal = (r) => { const v = parseInt(r.TA, 10); return Number.isFinite(v) && v > -90 ? v : null; };   // -99 = 값 없음(지난 시간)

// 받은 줄 중 가장 최근 발표(기온이 하나라도 있는) — { fc, rows } 또는 null
function taLatest(rows) {
  const fcs = [...new Set(rows.filter((r) => taVal(r) != null).map((r) => r.TM_FC))].sort();
  if (!fcs.length) return null;
  const fc = fcs[fcs.length - 1];
  return { fc, rows: rows.filter((r) => r.TM_FC === fc) };
}
// 고를 거리 — 발효시각마다 하나(00시 = 아침 최저, 12시 = 낮 최고). today = 'YYYYMMDD'(이름의 오늘·내일 기준)
function taOptions(rows, today) {
  const by = new Map();
  for (const r of rows) {
    const ef = String(r.TM_EF || ''), h = ef.slice(8, 10);
    if (!/^\d{12}$/.test(ef) || (h !== '00' && h !== '12') || taVal(r) == null || !fctZoneOf(r.REG_ID)) continue;   // n = 우리 지도에 이어지는 도시만(북한 등 빼고)
    by.set(ef, (by.get(ef) || 0) + 1);
  }
  return [...by.keys()].sort().map((ef) => {
    const d = taDayDiff(today, ef.slice(0, 8)), day = +ef.slice(6, 8), max = ef.slice(8, 10) === '12';
    const rel = TA_REL[d] || '';
    return { ef, day, max, n: by.get(ef), what: max ? '낮 최고' : '아침 최저', label: `${rel ? `${rel}(${day}일)` : `${day}일`} ${max ? '낮 최고' : '아침 최저'}` };
  });
}
// 발효시각 ef 의 도시 기온 → 지도 조각별 평균(한 조각에 도시가 둘이면 — 울릉·순천)
function taZoneValues(rows, ef) {
  const acc = {};
  for (const r of rows) {
    if (r.TM_EF !== ef) continue;
    const v = taVal(r), z = v == null ? null : fctZoneOf(r.REG_ID);
    if (!z) continue;
    const a = (acc[z] ||= [0, 0]); a[0] += v; a[1]++;
  }
  const out = {};
  for (const [z, [s, n]] of Object.entries(acc)) out[z] = Math.round(s / n);
  return out;
}
// 시군 지도 조각마다 값 — 그대로 있으면 그 값, 없으면 이름 앞부분이 같은 예보 조각(서울 → 서울서북권 등 4권역, 제주시 → 제주시동부 등),
// 그래도 없으면(제주도산지) 같은 시도에서 가장 가까운 조각. near(id, ids) = 가장 가까운 id. → { vals, filled(빌려 쓴 조각 수) }
function taFillZones(src, ids, near) {
  const vals = {}, keys = Object.keys(src);
  let filled = 0;
  for (const id of ids) {
    if (src[id] != null) { vals[id] = src[id]; continue; }
    const pre = keys.filter((k) => id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (pre) { vals[id] = src[pre]; filled++; }
  }
  const base = Object.keys(vals);   // 가까운 조각은 위 두 길로 값을 얻은 조각에서만(빌린 값을 또 빌리지 않게)
  for (const id of ids) {
    if (vals[id] != null) continue;
    const sido = id.split('/')[0], cand = base.filter((k) => k.split('/')[0] === sido);
    const n = cand.length ? near(id, cand) : null;
    if (n) { vals[id] = vals[n]; filled++; }
  }
  return { vals, filled };
}
// 시도 지도 — 그 시도 도시들의 평균. 시도 지도엔 광주 조각이 없어 전남에 넣는다(통보문 색칠과 같음)
function taSidoValues(src, sidoIds) {
  const acc = {};
  for (const [z, v] of Object.entries(src)) {
    let s = z.split('/')[0];
    if (!sidoIds.includes(s) && s === '광주') s = '전남';
    if (!sidoIds.includes(s)) continue;
    const a = (acc[s] ||= [0, 0]); a[0] += v; a[1]++;
  }
  const out = {};
  for (const [s, [t, n]] of Object.entries(acc)) out[s] = Math.round(t / n);
  return out;
}

// ── 화면 ──
let taRows = [];       // 가장 최근 발표의 줄
let taFc = '';         // 그 발표시각
let taPickList = [];   // taOptions
let taPickIndex = -1;
let taFetchSeq = 0;    // 불러오기 차례 번호 — 겹치면 마지막 것만
let taLoadFx = null;   // 켜 둔 작업 중 효과 대상(js/busy-fx.js)
const TA_ACT_LABEL = { retry: '다시 시도', helper: '확장팩 안내 보기', helperOld: '확장팩 안내 보기', api: 'API 설정 열기' };
// 결과 카드 문구 { tone, title, meta, lines[], detail, actions[{id,label}], toast } — 특보·통보문 결과 카드와 같은 모양
function taResultView(r) {
  r = r || {};
  const k = r.kind;
  if (k === 'busy') return { tone: 'busy', title: '기온 불러오는 중…', meta: '', lines: [], detail: '', actions: [], toast: '기온 불러오는 중…' };
  const meta = r.fc ? `${tmShort(r.fc)} 발표 · 단기예보 육상` : '';
  if (k === 'ok') {
    const title = `불러오기 완료 — ${r.n}가지`;
    return { tone: 'ok', title, meta, lines: ['아래에서 고르고 ‘선택한 기온 칠하기’를 누르세요.', `색은 기상청 예보 해설 기온 분포도와 같아요(1℃ 한 칸, ${TA_KMA_MIN}~${TA_KMA_MAX}℃).`], detail: '', actions: [], toast: title };
  }
  if (k === 'none') {
    const title = '지금 단기예보에 기온이 없어요';
    return { tone: 'ok', title, meta, lines: ['오류가 아니에요. 다음 발표(05·11·17시) 뒤 다시 눌러 주세요.'], detail: '', actions: [], toast: title };
  }
  const F = {
    helperOff: () => [r.desktop ? '내장 기능 확장팩이 응답하지 않아요' : '기능 확장팩이 꺼져 있어요', r.desktop ? '앱을 완전히 닫았다가 다시 실행한 뒤 다시 눌러 주세요.' : '‘확장팩 안내 보기’대로 켜 주세요.', ['helper', 'retry']],
    helperOld: () => ['기능 확장팩이 옛 버전이에요', r.desktop ? '앱을 최신 버전으로 업데이트한 뒤 다시 눌러 주세요.' : 'WNS_START를 다시 실행하면 최신으로 바뀌어요.', ['helperOld', 'retry']],
    net: () => [r.timeout ? '기상청 응답이 너무 늦어요' : '기상청에 연결되지 않아요', '인터넷(사내망) 연결을 확인하고 잠시 뒤 다시 눌러 주세요.', ['retry']],
    server: () => ['기상청 서버가 잠시 응답하지 않아요', '1~2분 뒤 다시 눌러 주세요.', ['retry']],
    key: () => [r.maybeQuota ? '인증키가 막혔거나 오늘 조회 횟수를 넘었어요' : '인증키가 맞지 않아요', '오른쪽 아래 ‘API 설정’에서 인증키를 확인하거나, 칸을 비워 기본 키로 해 보세요. 잠시 뒤 다시 눌러도 돼요.', ['api', 'retry']],
    quota: () => ['오늘 쓸 수 있는 조회 횟수를 넘었어요', '잠시 뒤 다시 하거나, ‘API 설정’에 개인 인증키를 넣으면 바로 됩니다.', ['api', 'retry']],
    empty: () => ['기상청이 빈 응답을 보냈어요', '잠시 뒤 다시 눌러 주세요.', ['retry']],
    format: () => ['단기예보 표가 아닌 응답이 왔어요', '기상청이 점검 중이거나 형식이 바뀌었을 수 있어요. 잠시 뒤 다시 눌러 주세요.', ['retry']],
    other: () => ['알 수 없는 문제가 생겼어요', '잠시 뒤 다시 눌러 주세요.', ['retry']],
  };
  const [t, todo, acts] = (F[k] || F.other)();
  const title = `불러오지 못했어요 — ${t}`;
  return { tone: 'err', title, meta, lines: [todo, '지도는 그대로예요.'], detail: r.detail ? `기술 정보: ${r.detail}` : '', actions: acts.map((id) => ({ id, label: TA_ACT_LABEL[id] })), toast: title };
}
function showTaResult(r, quiet) {
  if (taLoadFx) { fxBusy(taLoadFx, false); taLoadFx = null; }
  const box = $('#taResult'); if (!box) return;
  if (!r) { box.hidden = true; box.textContent = ''; delete box.dataset.tone; return; }
  const v = taResultView({ ...r, desktop: WNS_DESKTOP });
  box.dataset.tone = v.tone;
  box.innerHTML = `<div class="wrnResIc">${WRN_ICON[v.tone] || WRN_ICON.info}</div>` +
    '<div class="wrnResBody"><div class="wrnResT"></div><div class="wrnResM"></div><ul class="wrnResL"></ul><div class="wrnResD"></div><div class="wrnResA"></div></div>';
  box.querySelector('.wrnResT').textContent = v.title;
  const put = (sel, txt) => { const n = box.querySelector(sel); if (txt) n.textContent = txt; else n.remove(); };
  put('.wrnResM', v.meta); put('.wrnResD', v.detail);
  const ul = box.querySelector('.wrnResL');
  for (const line of v.lines) { const li = document.createElement('li'); li.textContent = line; ul.append(li); }
  if (!v.lines.length) ul.remove();
  const acts = box.querySelector('.wrnResA');
  const run = { retry: () => fetchTemp(), helper: () => wnsHelperOffNotice(), helperOld: () => wnsHelperOffNotice('old', 'kma'), api: () => apiPop(true) };
  v.actions.forEach((a, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = a.label; b.dataset.act = a.id;
    if (!i) b.className = 'pri';
    b.onclick = (e) => { e.stopPropagation(); run[a.id](); };
    acts.append(b);
  });
  if (!v.actions.length) acts.remove();
  box.hidden = false;
  if (!quiet) status(v.toast, r.kind === 'busy', v.tone === 'busy' ? '' : v.tone);
}
// 받은 글 → { kind:'ok', fc, rows } · { kind:'none', fc } · 오류 { kind, detail }
function taReadText(t) {
  t = String(t == null ? '' : t);
  if (!t.trim()) return { kind: 'empty' };
  const rows = parseFct(t);
  if (rows.length) {
    if (!rows.some((r) => r.TA !== undefined)) return { kind: 'format', detail: '기온(TA) 칸 없음' };   // 숫자만 쓰므로 한글 깨짐은 상관없다
    const l = taLatest(rows);
    return l ? { kind: 'ok', fc: l.fc, rows: l.rows } : { kind: 'none', fc: rows.map((r) => r.TM_FC).sort().pop() };
  }
  if (/START7777|REG_ID/.test(t)) return { kind: 'none' };   // 머리만 = 그 시간에 발표 없음
  const st = +((t.match(/"status"\s*:\s*"?(\d{3})/) || [])[1] || 0);
  const say = (((t.match(/"message"\s*:\s*"([^"]*)"/) || [])[1] || '').trim() || t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 120);
  if (st === 429 || /초과|한도/.test(say)) return { kind: 'quota', detail: say };
  if (st === 401 || st === 403 || /인증키|authKey/i.test(say)) return { kind: 'key', detail: say };
  if (st >= 500 || /점검/.test(say)) return { kind: 'server', detail: say };
  return { kind: 'format', detail: say };
}
const taYmd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const taYmdHm = (d) => taYmd(d) + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');

// [기온 불러오기] — 지난 24시간 발표를 받아 가장 최근 것. 반환: 고를 거리를 채웠으면 true, 없음 true, 못 불러옴 false, 밀림 null
async function fetchTemp(ev) {
  const seq = ++taFetchSeq;
  const stale = () => seq !== taFetchSeq;
  const fail = (f) => { if (stale()) return null; showTaResult(f); return false; };
  // 사이드바 물결(js/map-drop.js) — 통보문 불러오기와 같이 누르자마자, 누른 자리에서
  const shot = await panelDropShot(ev && ev.detail > 0 && (ev.clientX || ev.clientY) ? { x: ev.clientX, y: ev.clientY } : '#taLoad');
  if (stale()) return null;
  showTaResult({ kind: 'busy' });
  const fx = taLoadFx = [fxSec('fct'), $('#taLoad'), $('#taPickRow')];
  fxBusy(fx, true, { lines: 3, maxMs: 90000 });
  panelDropGo(shot);
  let got = false;
  try {
    const hp = await pingHelper();
    if (stale()) return null;
    if (!hp.up) return fail({ kind: 'helperOff' });
    const now = new Date(), from = new Date(now.getTime() - 24 * 3600e3);
    let r;
    try { r = await fetch(WNS_HELPER + '/api/kma?u=' + encodeURIComponent(apiUrl('fctLand', { TM1: taYmdHm(from), TM2: taYmdHm(now) }))); }
    catch (e) { return fail(wrnHttpFail(0, e && e.message)); }
    if (stale()) return null;
    if (!r.ok) { let b = ''; try { b = await r.text(); } catch (e) { /* 본문 없음 */ } return fail(wrnHttpFail(r.status, b)); }
    let t;
    try {
      const buf = await r.arrayBuffer();
      t = new TextDecoder('utf-8').decode(buf);
      if (!/[가-힣]/.test(t)) t = new TextDecoder('euc-kr').decode(buf);
    } catch (e) { return fail({ kind: 'net', detail: e && e.message }); }
    if (stale()) return null;
    const read = taReadText(t);
    if (read.kind === 'none') { taReset(); showTaResult(read); return true; }
    if (read.kind !== 'ok') return fail(read);
    taRows = read.rows; taFc = read.fc;
    taFillPick(taOptions(taRows, taYmd(now)));
    if (!taPickList.length) { taReset(); showTaResult({ kind: 'none', fc: read.fc }); return true; }
    showTaResult({ kind: 'ok', fc: read.fc, n: taPickList.length });
    got = true;
    return true;
  } finally {
    fxBusy(fx, false);
    if (taLoadFx === fx) taLoadFx = null;
    if (got) fxArrive([fxSec('fct'), $('#taResult'), $('#taPickRow')]);
  }
}
// 고르기 — 통보문 묶음 고르기와 같은 모양(.bulChoice). 고르기만으로 지도를 바꾸지 않는다. 처음엔 맨 앞(가장 가까운 때)
function taFillPick(list) {
  taPickList = list; taPickIndex = -1;
  const sel = $('#taPick'), row = $('#taPickRow');
  sel.textContent = '';
  list.forEach((it, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bulChoice'; b.setAttribute('aria-pressed', 'false');
    const label = document.createElement('span');
    label.className = 'bulChoiceName'; label.textContent = it.label;
    const meta = document.createElement('span');
    meta.className = 'bulChoiceMeta'; meta.textContent = `${it.what}기온 · 예보 도시 ${it.n}곳`;
    b.append(label, meta);
    b.onclick = () => taPick(i);
    sel.append(b);
  });
  row.style.display = list.length ? '' : 'none';
  $('#taPaint').disabled = !list.length;
  if (list.length) taPick(0);
}
function taPick(i) {
  const it = taPickList[+i]; if (!it) return;
  taPickIndex = +i;
  Array.from($('#taPick').children).forEach((b, k) => b.setAttribute('aria-pressed', String(k === taPickIndex)));
  $('#taPaint').disabled = false;
  $('#taPaint').title = `${it.label} 칠하기`;
}
// 다른 작업을 열 때·기온이 없는 응답을 받았을 때. card=true면 결과 카드도 치우고 진행 중인 불러오기를 버린다
function taReset(card) {
  taRows = []; taFc = ''; taPickList = []; taPickIndex = -1;
  const sel = $('#taPick'); if (sel) sel.textContent = '';
  const row = $('#taPickRow'); if (row) row.style.display = 'none';
  const b = $('#taPaint'); if (b) { b.disabled = true; b.title = ''; }
  const info = $('#taInfo'); if (info) info.textContent = '';
  if (card) { taFetchSeq++; showTaResult(null); }
}

// [선택한 기온 칠하기] — 지금 보던 예보 지도(시도군/시도)에, 아니면 시도군 지도에. 칠한 조각 수 반환(못 칠하면 0)
function taPaintPick() {
  const it = taPickList[taPickIndex]; if (!it) return 0;
  const src = taZoneValues(taRows, it.ef);
  if (!Object.keys(src).length) { status('이 시각 기온이 없어요 — 다시 불러오세요', true, 'err'); return 0; }
  pushUndo();
  const st = S.style === 'sgg' || S.style === 'sido' ? S.style : 'sgg';
  if (S.style !== st) setStyle(st);
  const ids = [...zoneEls.keys()];
  let vals, filled = 0;
  if (st === 'sido') vals = taSidoValues(src, ids);
  else {
    const cen = (id) => { const r = zoneRectRoot(zoneEls.get(id)[0].el); return [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]; };
    const near = (id, cand) => { const [x, y] = cen(id); let best = null, bd = Infinity; for (const c of cand) { const [cx, cy] = cen(c); const d = (cx - x) ** 2 + (cy - y) ** 2; if (d < bd) { bd = d; best = c; } } return best; };
    ({ vals, filled } = taFillZones(src, ids, near));
  }
  const F = {};
  for (const [id, v] of Object.entries(vals)) F[id] = taKmaColor(v);
  S.fillsByStyle[st] = F;
  (S.softZonesByStyle ||= {})[st] = [];   // 기온은 경계가 애매한 표현이 없다(부드러운 경계 대상 없음)
  renderFills();
  // 통보문이 만든 숫자 라벨·산(강수량 칠의 것)은 이제 안 맞는다 — 지운다(손으로 만든 것은 그대로)
  S.labels = S.labels.filter((b) => !b.bul); renderLabels();
  S.mtns = (S.mtns || []).filter((m) => !m.bul); renderMtns();
  bulSpecs = []; renderBulList(); setBulInfo('', []);
  // 제목·단위·날짜 — 자동 문구일 때만(사용자가 고친 제목은 그대로)
  let tx = autoTitleTexts(it.max ? '낮 최고기온' : '아침 최저기온', '단위 : ℃');
  const dateRe = /^(?:(?:오늘|내일|모레|글피|어제)(?:\s*[~∼-]\s*(?:오늘|내일|모레|글피))?|\d{1,2}\s*(?:일\s*)?(?:[~∼-]\s*\d{1,2}\s*)?일)$/;   // '내일~모레'·'18~19일'·'20일'
  const dt = S.texts.find((x) => !x.off && dateRe.test(String(x.txt || '').trim()));
  if (dt && dt.txt !== `${it.day}일`) { dt.txt = `${it.day}일`; delete dt.runs; tx = true; }
  if (tx) renderTexts();
  refreshPanel();
  const vs = Object.values(vals), lo = Math.min(...vs), hi = Math.max(...vs);
  const out = vs.filter((v) => v < TA_KMA_MIN || v > TA_KMA_MAX).length;
  const parts = [`${Object.keys(F).length}개 ${st === 'sido' ? '시도' : '시군'} 칠함`, `${lo}~${hi}℃`];
  if (filled) parts.push(`예보 없는 ${filled}곳은 이웃 값`);
  if (out) parts.push(`색상표 밖 ${out}곳은 끝 색`);
  $('#taInfo').textContent = `${it.label} · ${parts.join(' · ')}`;
  status(`기온 색칠 — ${it.label} · ${parts.join(' · ')}`);
  fxArrive([fxSec('fct'), '#taPaint', $('#taInfo')]);
  return Object.keys(F).length;
}
