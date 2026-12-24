/* [모듈] js/boot.js — 파일 끌어다 놓아 열기 + 앱 부팅 순서(build·wire·loadLayout·renderAll, 이어 열기, 타이머·자동 저장) — 반드시 마지막 */
'use strict';

// 파일을 창에 끌어다 놓으면 열기 (더블클릭 대안 — file://에서도 동작). .wcg.png / .json 모두.
// 자기 drop에서 전파를 막는 곳(배치 슬롯 등)이 창 쪽 드래그 카운트·오버레이를 정리할 때 부른다.
let dropHintReset = () => { const h = $('#dropHint'); if (h) h.classList.remove('on'); };
function setupDropOpen() {
  const hint = $('#dropHint');
  const hasFile = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  let over = 0;
  dropHintReset = () => { over = 0; hint.classList.remove('on'); };
  window.addEventListener('dragenter', (e) => { if (!hasFile(e)) return; e.preventDefault(); over++; hint.classList.add('on'); });
  window.addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  window.addEventListener('dragleave', (e) => { if (!hasFile(e)) return; over = Math.max(0, over - 1); if (!over) hint.classList.remove('on'); });
  window.addEventListener('drop', async (e) => {
    if (!hasFile(e)) return;
    e.preventDefault(); over = 0; hint.classList.remove('on');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    // 태풍 비교 지도에서 일반 이미지(.wcg 작업파일 제외)는 창 어디에 놓아도 대고 그리기 참고 이미지로.
    if (isTyphoonCompare() && /^image\//.test(f.type || '') && !/\.wcg/i.test(f.name)) { loadRefImgFromFile(f); return; }
    // JTWC 통보문 파일(.tcw 등 텍스트) — 태풍 지도로 그린다.
    if (/\.(tcw|txt|dat)$/i.test(f.name) || !/\.(png|json|wcg)/i.test(f.name)) {
      try {
        const txt = await f.text();
        if (/\bPGTW\b|\bWTPN|^\s*T\d{3}\s+\d+[NS]\s+\d+[EW]\s/m.test(txt)) {
          if (!isTyphoon()) { setStyle('typhoon'); markStyleBtns(); }
          const tp = $('#typPaste'); if (tp) tp.value = txt.slice(0, 100000);
          pushUndo(); if (applyTyphoonText(txt)) typArriveFx();   // 그렸으면 도착 효과(js/busy-fx.js)
          return;
        }
      } catch (e2) { /* 텍스트로 못 읽으면 아래 작업파일 경로로 */ }
    }
    try {
      const { data } = await readProjectFile(f);
      loadProjectData(data, null);
      addRecent(f.name, null, data);
      status('불러옴: ' + f.name);
    } catch (err) { status('이 파일은 열 수 없어요 — 날씨 CG 작업 파일(.wcg.png / .json) 또는 JTWC 통보문(.tcw)이어야 합니다', true); }
  });
}

// 첫 실행에만 UI를 순서대로 드러낸다. CG/S 상태·레이아웃·팝업의 기존 transform은 건드리지 않는다.
function startupUiEnter() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const plan = [];
  const add = (selector, base, step = 0) => {
    document.querySelectorAll(selector).forEach((node, i) => {
      if (!node.getClientRects().length || getComputedStyle(node).visibility === 'hidden') return;
      plan.push({ node, delay: Math.min(385, base + i * step) });
    });
  };
  add('#titlebar .tbMenus', 0);
  add('#titlebar .tbRight', 55);
  add('#appHeader', 90);
  add('#topbar', 130);
  add('#panel > .sec:not([style*="display: none"]) > h3', 150, 35);
  add('#panel > .panelFooter', 310);
  add('#startOverlay.on .startCard', 180);
  add('#cgSetupOv.on .cgsHead', 140);
  add('#cgSetupOv.on .cgsPane', 220, 80);
  add('#cgSetupOv.on .cgsFoot', 380);
  const animations = plan.filter(({node}) => typeof node.animate === 'function').map(({node, delay}) =>
    node.animate([{opacity: 0, filter: 'blur(7px)'}, {opacity: 1, filter: 'blur(0px)'}],
      {duration: 460, delay, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards'}));
  const cancel = () => {
    for (const animation of animations) animation.cancel();
    window.removeEventListener('pointerdown', cancel, true);
    window.removeEventListener('keydown', cancel, true);
  };
  // 애니메이션을 기다리게 하지 않는다. 첫 클릭/키 입력은 그대로 전달하고 효과만 끝낸다.
  window.addEventListener('pointerdown', cancel, {capture: true, passive: true});
  window.addEventListener('keydown', cancel, true);
  const finished = Promise.allSettled(animations.map(animation => animation.finished)).then(cancel);
  return {animations, finished, cancel};
}

buildFrame();
buildZones();
buildResBtns();
buildBgBtns();
buildStyleBtns();
wireTyphoonPanel();
wireCompareSection();
wireMapPos();
buildWrnCols();
buildPalette();
buildSwapBtns();
buildInsetPanel(); // 인셋 입력칸을 먼저 만들어야 syncPanelFromState가 채울 수 있다
wire();
setupDataPanels();   // 생활기상·미세먼지 섹션·API 설정의 공공데이터포털 키 칸 배선(js/data-load.js) — wire() 뒤(인증키 안내 클릭을 데이터 키 칸으로 덮는다)
dpAttachAll();   // 시스템 날짜·시각 칸(특보·예보 지난 날짜, 과거 태풍) → 근무표식 달력·시각 칸(js/date-picker.js) — 원래 input은 숨긴 채 값 그대로
ddAttachAll();   // 시스템 드롭다운(select 전부) → 우리 칸 + 토스 카드 목록(js/dropdown.js) — 원래 select는 숨긴 채 값·옵션·change 그대로
// 나중에 생기는 비교 카드·팝업의 날짜 칸·드롭다운도 빠짐없이 같은 입력기로(한 번 훑어 둘 다 없으면 지나감 — 지도 SVG 노드는 건너뜀).
{ const LATE = 'select,input[type=date],input[type=time],input[type=datetime-local]';
  const lateFields = new MutationObserver((records) => {
  for (const record of records) for (const node of record.addedNodes) {
    if (node.nodeType !== 1 || !node.isConnected || node instanceof SVGElement) continue;
    if (!node.matches(LATE) && !node.querySelector(LATE)) continue;
    dpAttachAll(node); ddAttachAll(node);
  }
}); lateFields.observe(document.body, { childList: true, subtree: true }); }
loadLayout();   // wire() 뒤라야 한다 — 창으로 옮겨도 핸들러가 이미 붙어 있어야 안 끊긴다
setupMenus();   // 추출·프로젝트를 상단 메뉴바 드롭다운으로 (loadLayout 뒤 — 사이드바에서 빼내야 하니)
setupStartScreen();   // 시작 화면의 저장 작업 이어보기 배선(장면 설정 자동 열기는 아래 작업 복원 판단 뒤)
syncPanelFromState();
markActive();
updateUndoBtns();
sizeFit();
applyView();
renderAll();
// 스테이지 크기(사이드바 토글·창 리사이즈)가 바뀌면 .fit을 정확한 해상도 비율로 다시 레터박스한다.
{ const st = $('#stage'); if (st && window.ResizeObserver) { let _roT = 0; const ro = new ResizeObserver(() => { if (_roT) return; _roT = requestAnimationFrame(() => { _roT = 0; applyView(); }); }); ro.observe(st); } }
window.addEventListener('resize', () => applyView());

// 앱을 '새 창으로 켜면'(=이 창 세션의 첫 실행) 늘 빈 화면(시작 안내)으로 시작한다.
// 지난 지도를 자동으로 띄우지 않는다. 새로고침(F5)일 때만(=세션 플래그 있음) 하던 작업을 이어 붙인다.
migrateLegacyVfScaleState();   // 옛 빌드가 일반 화면에서 자동 생성한 VF 100% 값을 한 번만 제거
// 기본 배치(배포 파일·슬롯)가 지난번과 달라졌는지 — 서명을 덮어쓰기 전에 비교해 둔다.
const _prevDeploySig = (() => { try { return localStorage.getItem(DEPLOY_DEFAULTS_KEY) || ''; } catch (e) { return ''; } })();
preferUpdatedDeploymentDefaults();
const defaultsChanged = deploymentDefaultsSignature() !== _prevDeploySig;
// 슬롯 적용 뒤 새로고침이면, 이어서 여는 작업에도 새 기본 배치를 한 번 적용한다.
const slotReapply = (() => { try { const v = sessionStorage.getItem('wcg_reapply_preset'); sessionStorage.removeItem('wcg_reapply_preset'); return !!v; } catch (e) { return false; } })();
const freshOpen = !sessionStorage.getItem('wcg_open');
sessionStorage.setItem('wcg_open', '1');
// '새로 시작' 후엔 선택 화면 대기 상태(새로고침에도 유지). 자동저장된 빈 작업을 로드하지 않고 시작화면을 띄운다.
const pendingStart = !!localStorage.getItem('wcg_pending_start');
const work = (freshOpen || pendingStart) ? null : loadWork();
if (work) {
  S = work;
  normStyle();   // 서울/태풍 데이터 로드 실패 시 저장된 지도 종류가 없으면 시도군으로
  bumpSeq();           // 저장본 id 뒤에서 새 id 발급
  applyVfDefaults();   // 이어서 열 때 VF면 라벨 92%·산 70% 강제
  buildZones(); markStyleBtns(); markResBtns();
  // 태풍 지도로 저장돼 있으면, 스타일 전환과 '똑같은' 배치가 나오도록 부팅에서도 배치를 재적용한다.
  // (안 그러면 저장된 옛 제목 위치가 남아, 특보/예보 갔다와야 제대로 바뀌는 경로 의존 버그가 생김)
  // 단 기본 배치가 그대로인 평범한 F5에서는 재적용하지 않는다 — 편집한 제목 내용·위치·범례가 배치값으로 덮였다.
  if (typeof isTyphoon === 'function' && isTyphoon()) {
    if (defaultsChanged || slotReapply) { const ap = applyPreset(); applyTyphoonStyle(); if (!ap) setTyphoonDefaultView(); }   // 구운 태풍 뷰가 있으면 그대로, 없으면 자동맞춤
    else applyTyphoonStyle();
  } else if (slotReapply) applyPreset(true);   // 슬롯 적용 직후 — 지금 화면에도 새 기본 배치가 바로 보이게
  restoreWrnRuntime();   // 특보 지도면 저장된 특보 목록·우선순위 복원(재오픈 후 편집 가능하게) — renderAll 앞이라야 자동 범례가 빈 채로 안 그려진다
  syncPanelFromState(); renderAll();
  showPresetInfo();
  flash('하던 작업 이어서 열었습니다');
} else {
  applyPreset();   // 저장해 둔 기본 배치(있으면)로 베이스 지도만 (showPresetInfo는 안에서 부른다)
  // 새 실행·새로 시작·복원할 작업 없음: 안내 버튼을 한 번 더 누르지 않고 곧바로 장면 설정.
  // loadProjectData(저장 파일/최근 작업/이어보기)는 이 창을 닫고 불러온 구성을 그대로 쓴다.
  showStartScreen();
  openCgSetup();
}

wireTour();
setupDropOpen();   // 파일을 창에 끌어다 놓으면 열기
setupPopSmooth();   // 팝업 크기가 내용 때문에 바뀌면 부드럽게(js/modals-notices.js — ResizeObserver)
// 처음엔 장면 설정을 먼저 쓴다. 시작 중에는 자동 둘러보기를 겹쳐 띄우지 않는다(상단 i로는 언제든 열 수 있음).
const tourWillOpen = freshOpen && !startScreenOn() && !localStorage.getItem(TOUR_KEY);
if (tourWillOpen) setTimeout(() => tourOpen(false), 650);
// 안 읽은 공지가 있으면 팝업 — 새로고침·새 접속 어느 쪽이든 매번 확인(닫으면 읽음처리돼 다신 안 뜸).
// 투어가 뜨는 첫 방문이면 투어 뒤에 겹쳐 뜨도록 조금 늦춘다.
setTimeout(checkNoticeOnBoot, tourWillOpen ? 1500 : 600);
// 구버전 헬퍼면 렌치(설정) 버튼에 빨간 점(웹판만) + 세션 첫 회 안내(공지 팝업 뒤에 오도록 조금 더 늦춤)
setTimeout(checkHelperFreshOnBoot, tourWillOpen ? 2400 : 1300);
// 앱 업데이트(데스크톱 — js/app-update.js): 설정 메뉴 '업데이트 확인'(데스크톱만 보임) + 메인이 새 판을 알리면 팝업(렌더·다른 팝업 뒤에). 웹판·옛 데스크톱은 아무것도 안 함
updWire();
// AI 연결(데스크톱 — js/llm-link.js): 설정 메뉴 'AI 연결' 묶음 + 메인이 건네는 Codex 명령 받기(켜 둔 때만 온다)
llmWire();

// 1.5초마다 + 창 닫을 때 자동 저장 (바뀐 게 있을 때만 쓴다)
setInterval(() => { if (!brushStroke) saveWork(); if (typeof tlCheckRows === 'function') tlCheckRows(); }, 1500);   // 브러쉬 드래그 중엔 건너뛴다(손 떼면 저장). 타임라인은 행 구성만 확인(가속 미리보기는 건드리지 않음)
window.addEventListener('beforeunload', saveWork);
// 닫기 전 묻기(데스크톱 — js/project-io.js): 지금 상태가 '저장 안 한 변경 없음' 기준(새로고침 전 변경은 이어받음).
// 창을 닫으려 하면 메인이 묻고(preload onCloseAsk) closeAsk가 답한다. 웹판·옛 데스크톱(onCloseAsk 없음)은 아무것도 안 한다.
if (window.wcgDesktop && typeof window.wcgDesktop.onCloseAsk === 'function') {
  workMarkBoot(!!work);
  window.addEventListener('beforeunload', workUnsavedKeep);   // 자동 저장(saveWork) 뒤에 — 새로고침해도 '변경 있음'을 이어받게
  window.wcgDesktop.onCloseAsk((id) => closeAsk(id));
}
// 가벼운 지도 위성 사진의 기본 토큰(데스크톱 — preload가 비동기로 받는다, 옛 데스크톱엔 없음). 보통은 이미 와 있고, 늦게 오면 그 화면을 다시(js/gl-basemap.js glbTokenArrived)
if (window.wcgDesktop && typeof window.wcgDesktop.mapboxTokenReady === 'function') {
  window.wcgDesktop.mapboxTokenReady().then((ok) => { if (ok) glbTokenArrived(); }, () => {});
}
document.fonts.ready.then(() => { renderLabels(); renderMtns(); renderSel(); });
if (freshOpen) startupUiEnter();
