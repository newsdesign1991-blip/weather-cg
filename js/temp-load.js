/* [모듈] js/temp-load.js — 기온으로 색칠(11-18): 단기예보 육상(fct_afs_dl)의 도시별 기온을 헬퍼로 받아 내일·모레 아침 최저·낮 최고를 기상청 예보 해설 기온 분포도 색(1℃)으로 시군에 칠한다. 5km 격자(11-19): 동네예보 격자(nph-dfs_shrt_grd TMN·TMX)를 받아 시군 칠 위에 해설 지도처럼 그림 한 장(S.taGrid · renderTaGrid) */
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

// ── 5km 격자(11-19) ──
// 사용자(11-19) '해설 지도를 그대로 넣을 순 없나' — 해설 그림은 칸당 230px라 늘리면 뭉개져, 그 그림의 원래 숫자인
// 동네예보 단기예보 격자(API허브 nph-dfs_shrt_grd, 5km, 149×253, 람베르트 정각원추)를 받아 우리 지도 모양대로 그린다.
// 섬·바닷가 작은 따뜻한 점까지 해설 지도처럼 나온다. 아침 최저 = TMN(그날 06시), 낮 최고 = TMX(그날 15시).
// 시군 칠(위 taZoneValues)은 그대로 하고 그 위에 그림 한 장을 얹는다(격자를 지우면 시군 칠이 보인다).
const TA_GNX = 149, TA_GNY = 253;
// 기상청 동네예보 격자 변환 상수(지구 반경 6371.00877km, 격자 5km, 표준위도 30·60°, 기준 126°E·38°N = 격자 43·136)
const TA_LCC = (() => {
  const D = Math.PI / 180, s1 = 30 * D, s2 = 60 * D, olat = 38 * D, q = Math.PI * 0.25;
  const re = 6371.00877 / 5;
  const sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(Math.tan(q + s2 * 0.5) / Math.tan(q + s1 * 0.5));
  const sf = (Math.pow(Math.tan(q + s1 * 0.5), sn) * Math.cos(s1)) / sn;
  const ro = (re * sf) / Math.pow(Math.tan(q + olat * 0.5), sn);
  return { re, sn, sf, ro, olon: 126 * D, XO: 43, YO: 136 };
})();
// 람베르트는 위도만으로 반경(ra), 경도만으로 각(θ)이 정해진다 — 메르카토르 지도 픽셀은 열마다 경도, 줄마다 위도가 같아 따로 구해 둔다
const taLccRa = (latRad) => (TA_LCC.re * TA_LCC.sf) / Math.pow(Math.tan(Math.PI * 0.25 + latRad * 0.5), TA_LCC.sn);
const taLccTh = (lonRad) => { let t = lonRad - TA_LCC.olon; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; return t * TA_LCC.sn; };
// 경위도(도) → 격자 번호 [x, y](1부터, 소수 — 서울 60·127)
function taGridXY(lon, lat) {
  const D = Math.PI / 180, ra = taLccRa(lat * D), th = taLccTh(lon * D);
  return [ra * Math.sin(th) + TA_LCC.XO, TA_LCC.ro - ra * Math.cos(th) + TA_LCC.YO];
}
// 받은 격자 글 → Int8Array(149×253, 남서 → 북동, 한 줄 = 서 → 동) — 값 없음(-99, 바다) = -128. 칸 수가 다르면 null
function taGridParse(t) {
  const m = String(t == null ? '' : t).match(/-?\d+(?:\.\d+)?/g);
  if (!m || m.length !== TA_GNX * TA_GNY) return null;
  const a = new Int8Array(m.length);
  for (let i = 0; i < m.length; i++) { const v = +m[i]; a[i] = v <= -90 ? -128 : Math.max(-127, Math.min(127, Math.round(v))); }
  return a;
}
// 작업 파일·되돌리기에 넣는 글(base64, 37,697바이트 → 약 50KB) ↔ Int8Array
function taGridEnc(a) {
  let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, new Uint8Array(a.buffer, a.byteOffset + i, Math.min(0x8000, a.length - i)));
  return btoa(s);
}
function taGridDec(s) {
  let b;
  try { b = atob(String(s || '')); } catch (e) { return null; }
  if (b.length !== TA_GNX * TA_GNY) return null;
  const a = new Int8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = (b.charCodeAt(i) << 24) >> 24;
  return a;
}
// 받은 격자 글 → Float32Array(소수 그대로 — 풍속 0.1 등, 값 없음 = NaN). 칸 수가 다르면 null
function taGridParseF(t) {
  const m = String(t == null ? '' : t).match(/-?\d+(?:\.\d+)?/g);
  if (!m || m.length !== TA_GNX * TA_GNY) return null;
  const f = new Float32Array(m.length);
  for (let i = 0; i < m.length; i++) { const v = +m[i]; f[i] = v <= -90 ? NaN : v; }
  return f;
}
// 작업 파일 글 2판(fmt 2 — 모든 항목): 값×10 을 Int16(없음 = -32768)으로, base64 약 100KB ↔ Float32Array(NaN)
function taGridEnc16(f) {
  const a = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = f[i]; a[i] = v !== v ? -32768 : Math.max(-32767, Math.min(32767, Math.round(v * 10))); }
  const u = new Uint8Array(a.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, Math.min(u.length, i + 0x8000)));
  return btoa(s);
}
function taGridDec16(s) {
  let b;
  try { b = atob(String(s || '')); } catch (e) { return null; }
  if (b.length !== TA_GNX * TA_GNY * 2) return null;
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  const a = new Int16Array(u.buffer), f = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) f[i] = a[i] === -32768 ? NaN : a[i] / 10;
  return f;
}
// 값 마당(Float32, 없음 = NaN) — 바다 칸을 이웃 육지 값으로 n겹 채운다(해안선 픽셀이 바다 칸에 걸려 비지 않게).
// a = Int8Array(-128 = 없음) 또는 Float32Array(NaN = 없음). cat(범주 — 비/눈 형태·하늘)이면 평균 대신 이웃에 가장 많은 값
function taGridField(a, n, cat) {
  const W = TA_GNX, H = TA_GNY;
  let f = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) { const v = a[i]; f[i] = v === -128 || v !== v ? NaN : v; }   // -128 = Int8 판의 '없음'(실제 값으로는 안 나옴)
  for (let k = 0; k < (n == null ? 2 : n); k++) {
    const g = f.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (f[i] === f[i]) continue;
      let s = 0, c = 0, best = NaN, bc = 0;
      const cnt = cat ? new Map() : null;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= W) continue;
          const v = f[yy * W + xx]; if (v !== v) continue;
          s += v; c++;
          if (cat) { const m = (cnt.get(v) || 0) + 1; cnt.set(v, m); if (m > bc) { bc = m; best = v; } }
        }
      }
      if (c) g[i] = cat ? best : s / c;
    }
    f = g;
  }
  return f;
}
// 범주 값(비/눈 형태·하늘) — 네 칸 중 겹선형 무게가 가장 큰 범주(경계가 칸 모양으로 각지지 않게). 넷 다 비면 NaN
function taGridCat(f, gx, gy) {
  const x = gx - 1, y = gy - 1, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const vs = [NaN, NaN, NaN, NaN], ws = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || yy < 0 || xx >= TA_GNX || yy >= TA_GNY) continue;
    const v = f[yy * TA_GNX + xx]; if (v !== v) continue;
    const w = ((k & 1) ? tx : 1 - tx) * ((k >> 1) ? ty : 1 - ty);
    let j = 0; while (j < k && vs[j] !== v) j++;
    if (j < k) ws[j] += w; else { vs[k] = v; ws[k] = w; }
  }
  let best = NaN, bw = 1e-6;
  for (let k = 0; k < 4; k++) if (vs[k] === vs[k] && ws[k] > bw) { bw = ws[k]; best = vs[k]; }
  return best;
}
// 격자 번호(1부터, 소수) 자리의 값 — 네 칸 겹선형, 빈 칸은 빼고 나머지로. 넷 다 비면 NaN
function taGridAt(f, gx, gy) {
  const x = gx - 1, y = gy - 1, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  let s = 0, w = 0;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || yy < 0 || xx >= TA_GNX || yy >= TA_GNY) continue;
    const v = f[yy * TA_GNX + xx]; if (v !== v) continue;
    const ww = ((k & 1) ? tx : 1 - tx) * ((k >> 1) ? ty : 1 - ty);
    s += v * ww; w += ww;
  }
  return w > 1e-6 ? s / w : NaN;
}
// 고른 기온(taOptions 한 개) → 격자 요청 { tmfc(발표 YYYYMMDDHH), tmef(발효), vars } — 시군 칠과 같은 발표(fc = TM_FC)
function taGridTm(fc, it) {
  const day = String(it.ef).slice(0, 8);
  return { tmfc: String(fc).slice(0, 10), tmef: day + (it.max ? '15' : '06'), vars: it.max ? 'TMX' : 'TMN' };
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
  if (k === 'busy') return { tone: 'busy', title: '예보 불러오는 중…', meta: '', lines: [], detail: '', actions: [], toast: '예보 불러오는 중…' };
  const meta = r.fc ? `${tmShort(r.fc)} 발표 · 단기예보 육상` : '';
  if (k === 'ok') {
    const title = '불러오기 완료';
    const g = r.gfc ? `5km 격자 예보 ${tmShort(r.gfc + '00')} 발표 — 시각 기온·비/눈·강수량 등도 고를 수 있어요.`
      : `5km 격자 예보는 못 받았어요(${taGridWhy(r.gErr) || '알 수 없음'}) — 아침·낮 기온만 시군으로 칠해요.`;
    return { tone: r.gfc ? 'ok' : 'warn', title, meta, lines: ['위에서 항목, 아래에서 때를 고르고 ‘선택한 예보 칠하기’를 누르세요.', g], detail: '', actions: [], toast: title };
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
// 받은 격자 글 → { kind:'ok', f(Float32Array, NaN = 없음), n(값 있는 칸) } · { kind:'none' } · { kind:'apply' }(이 키에 격자 활용신청 안 됨) · 오류(taReadText와 같은 종류)
// (11-19) 기상청이 가끔 같은 요청에 전부 -99(none)를 준다 — 받는 쪽(gfFetchOne)이 다시 받는다
function taGridRead(t) {
  t = String(t == null ? '' : t);
  if (!t.trim()) return { kind: 'empty' };
  const f = taGridParseF(t);
  if (f) { let n = 0; for (let i = 0; i < f.length; i++) if (f[i] === f[i]) n++; return n ? { kind: 'ok', f, n } : { kind: 'none' }; }
  if (/활용\s*신청/.test(t)) return { kind: 'apply' };
  const r = taReadText(t);
  return r.kind === 'ok' || r.kind === 'none' || r.kind === 'empty' ? { kind: 'format', detail: '격자 칸 수가 다름' } : r;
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
    taRows = read.rows; taFc = read.fc; taTmList = taOptions(taRows, taYmd(now));
    // 5km 격자 예보 — 가장 최근 발표 찾기(js/grid-load.js). 못 찾아도 아침·낮 기온(시군)은 쓴다
    const gp = await gfProbe(stale);
    if (stale()) return null;
    gfShowPick();
    if (!taTmList.length && !gfFc) { taReset(); showTaResult({ kind: 'none', fc: read.fc }); return true; }
    showTaResult({ kind: 'ok', fc: read.fc, n: taTmList.length, gfc: gfFc, gErr: gp && gp.kind !== 'ok' ? gp : null });
    got = true;
    return true;
  } finally {
    fxBusy(fx, false);
    if (taLoadFx === fx) taLoadFx = null;
    if (got) fxArrive([fxSec('fct'), $('#taResult'), $('#taPickRow')]);
  }
}
// 고르기(아침·낮 기온) — 통보문 묶음 고르기와 같은 모양(.bulChoice). 고르기만으로 지도를 바꾸지 않는다. 처음엔 맨 앞(가장 가까운 때).
// 다른 항목(시각 기온·비/눈 등)은 js/grid-load.js gfShowPick 이 같은 자리(#taPick)에 그린다
function taFillPick(list) {
  taPickList = list; taPickIndex = -1;
  const sel = $('#taPick'), row = $('#taPickRow');
  sel.textContent = '';
  sel.className = 'bulChoices';
  if ($('#taPickHead')) $('#taPickHead').textContent = '색칠할 기온 선택';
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
  taRows = []; taFc = ''; taTmList = []; taPickList = []; taPickIndex = -1; taGridGot = null; taGridSeq++;
  gfReset();
  const sel = $('#taPick'); if (sel) sel.textContent = '';
  const row = $('#taPickRow'); if (row) row.style.display = 'none';
  const b = $('#taPaint'); if (b) { b.disabled = true; b.title = ''; }
  const info = $('#taInfo'); if (info) info.textContent = '';
  if (card) { taFetchSeq++; showTaResult(null); }
}

// ── 5km 격자 받기·칠하기 전 ──
let taTmList = [];      // 아침·낮 기온 고를 거리(taOptions) — 항목을 바꿨다 돌아와도 다시 쓴다
let taGridGot = null;   // 칠하기 직전에 받은 격자 { it, f, tm } — taPaintPick 이 쓰고 비운다
let taGridErr = null;   // 받으려다 못 받은 까닭(같은 칠하기 한 번)
let taGridSeq = 0;      // 받기 차례 번호 — 그사이 다시 누르거나 새로 불러오면 앞 것은 버린다
const TA_GRID_PREF = 'wcg_ta_grid';   // 이 컴퓨터 선택(켬 기본) — 작업 내용이 아니라 버릇이라 localStorage
function taGridPref() { try { return localStorage.getItem(TA_GRID_PREF) !== '0'; } catch (e) { return true; } }
function taGridPrefSet(on) { try { localStorage.setItem(TA_GRID_PREF, on ? '1' : '0'); } catch (e) { /* 저장 못 함 — 이번 실행만 */ } }
const taGridWanted = () => !!($('#taGridOn') && $('#taGridOn').checked);
// 못 받은 까닭 한 줄
function taGridWhy(g) {
  if (!g) return '';
  if (g.kind === 'apply') return '이 인증키는 격자 자료 활용신청이 안 돼 있어요(API허브 → 동네예보 격자자료 → 2.1 단기예보)';
  if (g.kind === 'none') return '이 시각 격자 자료가 아직 없어요';
  return taResultView(Object.assign({ desktop: WNS_DESKTOP }, g)).title.replace(/^불러오지 못했어요 — /, '');
}
// 고른 기온의 격자 받기 → taGridRead 결과(+ tm) — 받기·다시 받기·캐시는 js/grid-load.js gfFetchOne
async function taFetchGrid(it) {
  const tm = taGridTm(taFc, it);
  const hp = await pingHelper();
  if (!hp.up) return { kind: 'helperOff', tm };
  return Object.assign(await gfFetchOne(tm.vars, tm.tmfc, tm.tmef), { tm });
}
// [선택한 예보 칠하기] — 아침·낮 기온은 여기, 다른 항목은 gfPaintGo(js/grid-load.js).
// 격자를 켜 두었으면 먼저 받고(작업 중 표시), 받든 못 받든 칠한다(못 받으면 시군 칠만 + 까닭)
async function taPaintGo() {
  if (gfKind !== 'tm') return gfPaintGo();
  const it = taPickList[taPickIndex]; if (!it) return 0;
  taGridGot = null; taGridErr = null;
  if (!taGridWanted()) return mapDrop(taPaintPick, '#taPaint');
  const seq = ++taGridSeq, btn = $('#taPaint'), fx = [btn];
  btn.disabled = true;
  fxBusy(fx, true, { lines: 1, maxMs: 60000 });
  status('5km 격자 기온 받는 중…', true);
  let g;
  try { g = await taFetchGrid(it); }
  catch (e) { g = { kind: 'other', detail: e && e.message }; }
  finally { fxBusy(fx, false); btn.disabled = !taPickList.length; }
  if (seq !== taGridSeq || taPickList[taPickIndex] !== it) { status(''); return 0; }   // 그사이 새로 불러왔거나 다시 눌렀다
  if (g.kind === 'ok') taGridGot = { it, f: g.f, tm: g.tm }; else taGridErr = g;
  return mapDrop(taPaintPick, '#taPaint');
}

// ── 5km 격자 그리기 ──
// 우리 지도 좌표(projLL, 메르카토르) 픽셀마다 경위도 → 격자 자리 → 네 칸 겹선형 값 → 해설 색상표 색. 그 공간(본토·각 인셋)의
// 지도 조각 윤곽을 한 경로로 합쳐 자른다(조각 사이 이음매 없음). 본토 그림 = #L_brush 맨 앞(브러쉬 덧칠 아래, 칠 위),
// 인셋 = 그 인셋 그룹의 조각들 바로 뒤. class 'brushLayer' 라서 바탕 지도·경계선 추출·AE 색 레이어·블라인드 바탕에선 빠지고
// '칠' 추출에는 남는다. AE 는 '기온_격자' 레이어(aeTaGridBlob), 애니는 첫 칠과 같이 나타난다(anim.js).
const TA_GRID_PPU = 2;          // 지도 단위당 픽셀(본토 약 1530×1960). 인셋은 × 인셋 배율
const TA_GRID_MAXPX = 6e6;      // 한 장 최대 픽셀
let _taGridSig = '';
let _taGridRange = null;        // 마지막으로 그린 격자에서 지도 안에 보이는 값 범위 [lo, hi]
let _taGridCls = new Set();     // 그 그림에 보이는 색 번호(범례·안내 — 범주·구간 항목)
// 보이는가 — 판이 있고, 숨김(off — [격자 지우기]·스위치 끄고 칠함)이 아니고, 시군·시도 지도일 때
const taGridShown = () => !!(S.taGrid && S.taGrid.v && !S.taGrid.off && (S.style === 'sgg' || S.style === 'sido'));
const taGridKind = (g) => (g && g.kind) || 'tm';   // kind 없음 = 11-19 첫 판(아침·낮 기온)
// 격자 그림 색 — { cat(범주), pal: [[r,g,b]…], idx(v) → 색 번호(-1 = 안 칠함) }. 기온(아침·낮·시각) = 해설 색상표, 나머지는 js/grid-load.js
function taGridStyle(kind) {
  if (kind === 'tm' || !GF_KINDS[kind] || GF_KINDS[kind].ta) {
    const top = TA_KMA.length - 1;
    return { cat: false, hex: TA_KMA, pal: TA_KMA.map((h) => hex2rgb(h)), idx: (v) => Math.max(0, Math.min(top, Math.round(v) - TA_KMA_MIN)) };
  }
  return gfStyle(kind);
}
// 저장 글 → 값(Float32, NaN = 없음). fmt 2 = Int16×10, 그 전(첫 판) = Int8
function taGridValues(g) {
  if (!g || !g.v) return null;
  if (g.fmt === 2) return taGridDec16(g.v);
  const a = taGridDec(g.v); if (!a) return null;
  const f = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) f[i] = a[i] === -128 ? NaN : a[i];
  return f;
}
// 한 공간 그림 → { url, x, y, w, h, n(칠한 픽셀), lo, hi(보이는 값 범위), cls(보이는 색 번호) } 또는 null
function taGridCanvas(f, box, ppu, clipD, sty) {
  sty = sty || taGridStyle('tm');
  const [x0, y0, x1, y1] = box;
  let W = Math.ceil((x1 - x0) * ppu), H = Math.ceil((y1 - y0) * ppu);
  if (!(W > 0 && H > 0)) return null;
  if (W * H > TA_GRID_MAXPX) { const k = Math.sqrt(TA_GRID_MAXPX / (W * H)); ppu *= k; W = Math.max(1, Math.ceil((x1 - x0) * ppu)); H = Math.max(1, Math.ceil((y1 - y0) * ppu)); }
  const { cx0, cy0, scale } = MAP.proj;
  const sinT = new Float64Array(W), cosT = new Float64Array(W), ra = new Float64Array(H);
  for (let i = 0; i < W; i++) { const th = taLccTh((x0 + (i + 0.5) / ppu) / scale + cx0); sinT[i] = Math.sin(th); cosT[i] = Math.cos(th); }
  for (let j = 0; j < H; j++) { const my = cy0 - (y0 + (j + 0.5) / ppu) / scale; ra[j] = taLccRa(2 * Math.atan(Math.exp(my)) - Math.PI / 2); }
  const pal = sty.pal, { XO, YO, ro } = TA_LCC, at = sty.cat ? taGridCat : taGridAt;
  const src = document.createElement('canvas'); src.width = W; src.height = H;
  const sx = src.getContext('2d'), img = sx.createImageData(W, H), d = img.data;
  const vv = new Int16Array(W * H).fill(-32768);   // 픽셀 값(반올림) — 잘라 낸 뒤 보이는 범위를 재려고
  const ci = new Uint8Array(W * H);                // 색 번호 + 1(0 = 안 칠함)
  let n = 0;
  for (let j = 0; j < H; j++) {
    const rj = ra[j];
    for (let i = 0; i < W; i++) {
      const v = at(f, rj * sinT[i] + XO, ro - rj * cosT[i] + YO);
      if (v !== v) continue;
      const k = sty.idx(v); if (k < 0) continue;
      const c = pal[k], p = j * W + i, o = p * 4;
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; vv[p] = Math.max(-32767, Math.min(32767, Math.round(v))); ci[p] = k + 1; n++;
    }
  }
  if (!n) return null;
  sx.putImageData(img, 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const ox = out.getContext('2d');
  ox.setTransform(ppu, 0, 0, ppu, -x0 * ppu, -y0 * ppu);
  ox.fill(new Path2D(clipD));
  ox.setTransform(1, 0, 0, 1, 0, 0);
  ox.globalCompositeOperation = 'source-in';
  ox.drawImage(src, 0, 0);
  const al = ox.getImageData(0, 0, W, H).data;
  let lo = Infinity, hi = -Infinity;
  const cls = new Set();
  for (let p = 0; p < vv.length; p++) { const v = vv[p]; if (v !== -32768 && al[p * 4 + 3] > 127) { if (v < lo) lo = v; if (v > hi) hi = v; cls.add(ci[p] - 1); } }
  return { url: out.toDataURL('image/png'), x: x0, y: y0, w: W / ppu, h: H / ppu, n, lo, hi, cls };
}
// S.taGrid 를 지도에 — renderFills 끝에서 부른다(같은 격자·같은 조각이면 아무것도 안 함). 지우기 단추 보이기도
function renderTaGrid() {
  const on = taGridShown(), row = $('#taGridRow');
  if (row) row.style.display = on ? '' : 'none';
  const imgs = svg.querySelectorAll('image.taGrid');
  if (!on) { if (imgs.length) { imgs.forEach((n) => n.remove()); bumpMapContent(); } _taGridSig = ''; return; }
  const sig = [S.taGrid.id || S.taGrid.v.length, taGridKind(S.taGrid), S.style, brushGeomRev].join('|');
  if (sig === _taGridSig && imgs.length) { if (animT == null) imgs.forEach((n) => n.removeAttribute('opacity')); return; }
  imgs.forEach((n) => n.remove());
  _taGridSig = sig; _taGridRange = null; _taGridCls = new Set();
  const vals = taGridValues(S.taGrid); if (!vals) return;
  const sty = taGridStyle(taGridKind(S.taGrid));
  const f = taGridField(vals, 2, sty.cat), by = new Map();
  for (const z of curZones()) {
    const k = z.inset || 'main';
    if (k !== 'main' && !S.insets[k]) continue;
    const b = by.get(k) || { d: '', box: [Infinity, Infinity, -Infinity, -Infinity] };
    b.d += z.d;
    if (z.bbox) { b.box[0] = Math.min(b.box[0], z.bbox[0]); b.box[1] = Math.min(b.box[1], z.bbox[1]); b.box[2] = Math.max(b.box[2], z.bbox[2]); b.box[3] = Math.max(b.box[3], z.bbox[3]); }
    by.set(k, b);
  }
  for (const [k, b] of by) {
    if (!(b.box[2] > b.box[0])) continue;
    const pad = 1, box = [b.box[0] - pad, b.box[1] - pad, b.box[2] + pad, b.box[3] + pad];
    const ppu = k === 'main' ? TA_GRID_PPU : TA_GRID_PPU * Math.max(1, +S.insets[k].s || 1);
    const r = taGridCanvas(f, box, ppu, b.d, sty); if (!r) continue;
    if (r.hi >= r.lo) _taGridRange = _taGridRange ? [Math.min(_taGridRange[0], r.lo), Math.max(_taGridRange[1], r.hi)] : [r.lo, r.hi];
    r.cls.forEach((c) => _taGridCls.add(c));
    const im = el('image', { class: 'brushLayer taGrid', 'data-tagrid': k, preserveAspectRatio: 'none', 'pointer-events': 'none', x: r.x, y: r.y, width: r.w, height: r.h, href: r.url });
    if (animT != null) im.setAttribute('opacity', '0');   // 애니 중에 새로 그렸으면 다음 프레임이 맞춘다
    if (k === 'main') { const p = $('#L_brush'); if (p) p.insertBefore(im, p.firstChild); }
    else {
      const p = $('#insetT-' + k); if (!p) continue;
      p.insertBefore(im, [...p.children].find((c) => !c.classList.contains('zone')) || null);   // 조각들 바로 뒤(브러쉬·경계선 아래)
    }
  }
  bumpMapContent();
}
// [격자 지우기] — 그림만 숨기고 시군 칠만 남긴다(판은 남겨 범례 단계가 그대로)
function taGridClear() {
  if (!S.taGrid || S.taGrid.off) return;
  pushUndo();
  S.taGrid.off = 1;
  renderFills();
  renderLegend();
  $('#taInfo').textContent = '';
  status('5km 격자를 지웠어요 — 시군 칠만 남았어요', false, 'ok');
}

// 통보문이 만든 숫자 라벨·산(강수량 칠의 것)은 이제 안 맞는다 — 지운다(손으로 만든 것은 그대로). 기온·격자 항목 칠 공용
function taClearBul() {
  S.labels = S.labels.filter((b) => !b.bul); renderLabels();
  S.mtns = (S.mtns || []).filter((m) => !m.bul); renderMtns();
  bulSpecs = []; renderBulList(); setBulInfo('', []);
}
// 날짜 글자(자동 문구일 때만) — '20일'·'20일 15시'·'20일 12~15시'·'19~20일'·'내일~모레' 꼴인 글자를 txt 로. 바꿨으면 true
const TA_DATE_RE = /^(?:(?:오늘|내일|모레|글피|어제)(?:\s*[~∼-]\s*(?:오늘|내일|모레|글피))?|\d{1,2}\s*(?:일\s*)?(?:[~∼-]\s*\d{1,2}\s*)?일(?:\s*\d{1,2}\s*(?:시\s*)?(?:[~∼-]\s*\d{1,2}\s*)?시)?)$/;
function taSetDate(txt) {
  const dt = S.texts.find((x) => !x.off && TA_DATE_RE.test(String(x.txt || '').trim())), one = !dt && S.texts.find((x) => !x.off && x.two && titleTwo(x) && TA_DATE_RE.test(x.two[0]));
  if (one && one.two[0] !== txt) { setTitleTwo(one, 0, txt); return true; }   // VF — 날짜와 제목을 한 줄로 이은 것
  if (!dt || dt.txt === txt) return false;
  dt.txt = txt; delete dt.runs;
  return true;
}
let _taLast = null;   // 마지막으로 칠한 기온 { st, vals: { 구역 id: ℃ } } — 도시별 숫자 라벨(js/llm-map.js label_values)이 읽는다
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
  _taLast = { st, vals };
  S.fillsByStyle[st] = F;
  (S.softZonesByStyle ||= {})[st] = [];   // 기온은 경계가 애매한 표현이 없다(부드러운 경계 대상 없음)
  // 5km 격자 — 칠하기 직전에 받은 것(taPaintGo)이 이 기온이면 시군 칠 위에 얹고, 아니면 옛 격자를 뺀다
  const g = taGridGot && taGridGot.it === it ? taGridGot : null;
  const gErr = !g && taGridWanted() ? taGridErr : null;
  taGridGot = null; taGridErr = null;
  if (g) S.taGrid = { kind: 'tm', fmt: 2, v: taGridEnc16(g.f), fc: g.tm.tmfc, ef: g.tm.tmef, vars: g.tm.vars, id: `${g.tm.tmfc}-${g.tm.tmef}-${Date.now().toString(36)}` };
  else delete S.taGrid;
  renderFills();
  taClearBul();
  // 제목·단위·날짜 — 자동 문구일 때만(사용자가 고친 제목은 그대로)
  const tx = autoTitleTexts(it.max ? '낮 최고기온' : '아침 최저기온', '단위 : ℃') | taSetDate(`${it.day}일`);
  if (tx) { renderTexts(); titleUnitAside(); }
  refreshPanel();
  renderLegend();   // 바람·강수량을 칠했다가 기온을 칠하면 앞 범례가 남았다(12-22)
  const vs = Object.values(vals), lo = Math.min(...vs), hi = Math.max(...vs);
  const out = vs.filter((v) => v < TA_KMA_MIN || v > TA_KMA_MAX).length;
  const parts = [`${Object.keys(F).length}개 ${st === 'sido' ? '시도' : '시군'} 칠함`, `${lo}~${hi}℃`];
  if (g) {   // 격자 = 지도 안에 보이는 값 범위(renderFills → renderTaGrid 가 방금 잼)
    const rg = _taGridRange || [lo, hi];
    parts.splice(0, 2, `5km 격자로 칠함(시군 ${Object.keys(F).length}개 밑칠)`, `${rg[0]}~${rg[1]}℃`);
    if (rg[0] < TA_KMA_MIN || rg[1] > TA_KMA_MAX) parts.push('색상표 밖은 끝 색');
  } else {
    if (filled) parts.push(`예보 없는 ${filled}곳은 이웃 값`);
    if (out) parts.push(`색상표 밖 ${out}곳은 끝 색`);
  }
  if (gErr) parts.push(`격자 못 받음 — ${taGridWhy(gErr)} · 시군 값만 칠함`);
  $('#taInfo').textContent = `${it.label} · ${parts.join(' · ')}`;
  status(`기온 색칠 — ${it.label} · ${parts.join(' · ')}`, false, gErr ? 'err' : '');
  fxArrive([fxSec('fct'), '#taPaint', $('#taInfo')]);
  return Object.keys(F).length;
}
