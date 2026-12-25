const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const appSource = require('../tools/app-source.cjs');   // js/·css/로 나뉜 앱을 '한 파일' 텍스트로 합쳐 읽는다(MODULES.md)
const path = require('node:path');
const vm = require('node:vm');

const html = appSource(path.join(__dirname, '..', 'index.html'));

function sliceBetween(startText, endText) {
  const start = html.indexOf(startText);
  const end = html.indexOf(endText, start);
  assert.notEqual(start, -1, `missing start marker: ${startText}`);
  assert.notEqual(end, -1, `missing end marker: ${endText}`);
  return html.slice(start, end);
}

function parserContext() {
  const context = {};
  vm.createContext(context);
  vm.runInContext(
    sliceBetween('const KMA_TERMS = {', 'function bulAssignDir(') + '\nthis.parseBulletin = parseBulletin; this.bulToken = bulToken; this.bulTokens = bulTokens; this.termSiguns = termSiguns; this.bulNames = bulNames; this.BUL_COMBOS = BUL_COMBOS;',
    context,
    { filename: 'bulletin-parser.js' },
  );
  return context;
}
const plain = (v) => JSON.parse(JSON.stringify(v));

test('"많은 곳" without its own region makes no numeric pseudo-region and keeps the base range', () => {
  const { parseBulletin } = parserContext();
  for (const line of ['- 제주도: 50~100mm(많은 곳 150mm 이상)', '- (강원) 강원영동: 30~80mm(많은 곳 80mm 이상)']) {
    const groups = plain(parseBulletin(line));
    assert.ok(groups.every((g) => g.tokens.every((t) => t.province || t.island)), line);
    assert.equal(groups.filter((g) => g.many).length, 0, line);   // 자리를 모르면 덧칠 그룹을 만들지 않는다
    const base = groups.find((g) => !g.many);
    assert.notEqual(base.labelTxt, '0');
    assert.match(base.regionText, /많은 곳 \d+⬆/);
  }
  const [b] = plain(parseBulletin('- 제주도: 50~100mm(많은 곳 150mm 이상)'));
  assert.equal(b.labelTxt, '50~100');
});

test('"많은 곳" with the region before it keeps that region and number', () => {
  const { parseBulletin } = parserContext();
  const groups = plain(parseBulletin('- 강원영동.경북북부: 30~80mm(강원영동, 경북북부동해안 많은 곳 100mm 이상)'));
  const many = groups.find((g) => g.many);
  assert.equal(many.labelTxt, '100⬆');
  assert.deepEqual(many.tokens.map((t) => t.province), ['강원', '경북']);
  assert.ok(groups.every((g) => g.tokens.every((t) => t.province || t.island)), 'no numeric pseudo-region');
});

test('"많은 곳" with the region after it still works', () => {
  const { parseBulletin } = parserContext();
  const many = plain(parseBulletin('- 강원영동: 30~80mm(많은 곳 강원북부산지 120mm 이상)')).find((g) => g.many);
  assert.equal(many.labelTxt, '120⬆');
  assert.deepEqual(many.tokens, [{ province: '강원', dir: '북부산지' }]);
});

test('"(X 제외)" becomes an exclusion instead of a direction', () => {
  const { parseBulletin } = parserContext();
  const [g] = plain(parseBulletin('- 광주.전남(남해안 제외): 10~40mm'));
  assert.deepEqual(g.tokens, [{ province: '광주', dir: '' }, { province: '전남', dir: '', exclude: '남해안' }]);
  const [j] = plain(parseBulletin('- 제주도(북부 제외): 5mm'));
  assert.deepEqual(j.tokens, [{ province: '제주', dir: '', exclude: '북부' }]);
});

test('dash variants, full-width colon and slash-separated regions are read', () => {
  const { parseBulletin } = parserContext();
  for (const line of ['– 강원영동: 10~40mm', '— 강원영동: 10~40mm', '− 강원영동: 10~40mm', '- 강원영동： 10~40mm']) {
    assert.equal(parseBulletin(line).length, 1, line);
  }
  const [g] = plain(parseBulletin('- 대구/경북: 10~40mm'));
  assert.deepEqual(g.tokens.map((t) => t.province), ['대구', '경북']);
  // 값 뒤 '/'로 이어지는 기존 다중 값 형식은 그대로
  const two = plain(parseBulletin('- (경상권) 부산.울산: 10~40mm / (22일) 대구.경북남부내륙: 5~20mm'));
  assert.equal(two.length, 2);
  // 콜론 없는 '값' 조각(숫자 포함)은 다음 조각 지역에 붙이지 않는다
  const val = plain(parseBulletin('- 강원영동: 30~80mm / 많은 곳 100mm 이상 / 경북북부: 10~40mm'));
  assert.deepEqual(val.map((v) => v.regionText), ['강원영동', '경북북부']);
  assert.ok(val.every((v) => v.tokens.every((t) => t.province)), 'no value text as a region');
});

test('the same region on several lines keeps only the larger value', () => {
  const { parseBulletin } = parserContext();
  const groups = plain(parseBulletin('- (21일) 강원영동: 50~100mm\n- (22일) 강원영동: 5~10mm'));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].labelTxt, '50~100');
});

test('numeric-only fragments are not region tokens', () => {
  const { bulToken } = parserContext();
  assert.equal(bulToken('1'), null);
  assert.deepEqual(plain(bulToken('서해5도')), { island: '옹진' });
});

// 12-25: 2026-12-25 17시 통보문 적설을 칠하니 당진·공주·계룡·청주·광주가 비고 '5~15'가 '5~20'으로 읽혔다
const TODAY = [
  '- (충청권) 충남서해안: 3~8cm(많은 곳 충남남부서해안 10cm 이상)/ 세종.충남북부내륙: 1~5cm/ 대전.충남남부내륙, 충북중.남부: 1~3cm',
  '- (전라권) 전북서해안.남부내륙, 전남광주서해안: 5~15cm(많은 곳 전라서해안 30cm 이상, 전북남부내륙 20cm 이상)/ 전남광주중부내륙.서부남해안: 3~8cm(많은 곳 10cm 이상)/ (25일) 전북북부내륙, 전남광주동부내륙: 1~5cm/ (25일) 전남광주남동부: 1cm 안팎',
];
test('묶어 부르는 이름(충남서해안·전남광주…·충북중.남부)도 시군이 하나도 안 빠진다', () => {
  const { parseBulletin, bulNames, termSiguns } = parserContext();
  const toks = TODAY.flatMap((l) => parseBulletin(l)).flatMap((g) => g.tokens);
  assert.ok(toks.every((t) => !t.dir || termSiguns(t.province + t.dir)), '정확한 표로 다 풀린다');
  const of = (...ps) => new Set(toks.filter((t) => ps.includes(t.province)).flatMap((t) => (t.dir ? [...termSiguns(t.province + t.dir)] : [t.province])));
  const all = (...ks) => ks.flatMap((k) => [...termSiguns(k)]);
  assert.deepEqual([...of('충남')].sort(), [...new Set(all('충남북부', '충남남부'))].sort());
  assert.deepEqual([...of('전북')].sort(), [...new Set(all('전북북서부', '전북북동부', '전북남서부', '전북남동부'))].sort());
  const jn = [...new Set(all('전남북서부', '전남북동부', '전남남서부', '전남남동부'))].filter((n) => n !== '흑산도').sort();
  assert.deepEqual([...of('전남')].sort(), jn);
  assert.ok(of('광주').has('광주'));
  assert.ok(of('충북').has('청주') && !of('충북').has('충주'), '충북은 중부·남부만');
  assert.equal(bulNames([{ province: '전남', dir: '없는말' }]), null);
});

test('묶음 이름은 예보용어 문서(2025-06 붙임 1·2)의 시군과 같다', () => {
  const { termSiguns } = parserContext();
  const eq = (k, s) => assert.deepEqual([...termSiguns(k)].sort(), s.split(' ').sort(), k);
  eq('충남남부내륙', '공주 계룡 논산 금산 부여 청양'); eq('충남남동부', '공주 계룡 논산 금산'); eq('충남서부', '서산 당진 예산 홍성 태안 보령 서천 청양 부여');
  eq('전북북부내륙', '진안 무주 장수 전주 익산 완주'); eq('전북남부내륙', '남원 임실 순창 정읍');
  eq('전남서해안', '영광 함평 목포 영암 무안 신안 진도 해남'); eq('전남남동부', '여수 광양 고흥 보성 순천'); eq('전남북동부', '곡성 구례 화순');
  eq('경북중부내륙', '안동 의성 청송'); eq('경북북서부', '상주 문경 예천'); eq('경남서부내륙', '진주 하동 산청 함양 거창 합천');
  // 도 하나를 나눠 부르는 말들은 합치면 빠짐·겹침 없이 도 전체
  const whole = (...ks) => { const l = ks.flatMap((k) => [...termSiguns(k)]).filter((n) => n !== '흑산도'); assert.equal(new Set(l).size, l.length, ks.join()); return l.length; };
  assert.equal(whole('충남북서부', '충남북동부', '충남남서부', '충남남동부'), 15);
  assert.equal(whole('전북북서부', '전북북동부', '전북남서부', '전북남동부'), 14);
  assert.equal(whole('전남북서부', '전남북동부', '전남남서부', '전남남동부'), 22);
  assert.equal(whole('경북북서부', '경북북동부', '경북중부', '경북남서부', '경북남동부'), 21);
  assert.equal(whole('경남중부', '경남동부', '경남북서부', '경남남서부'), 18);
  assert.equal(whole('전북서해안', '전북북부내륙', '전북남부내륙'), 14); assert.equal(whole('충남서해안', '충남북부내륙', '충남남부내륙'), 15);
  // 조합 조각이 하나라도 안 풀리면 그만큼 빈다
  for (const [k, v] of Object.entries(parserContext().BUL_COMBOS)) for (const p of v.split('+')) assert.ok(termSiguns(p), `${k} ← ${p}`);
});

test('전남광주·충남권 같은 묶음 이름은 그 표현에 드는 광역시까지 풀린다', () => {
  const { bulTokens } = parserContext();
  const t = (s) => plain(bulTokens(s)).map((x) => x.province + x.dir + (x.exclude ? '-' + x.exclude : '')).join(' ');
  assert.equal(t('전남광주'), '전남 광주');
  assert.equal(t('전남광주서해안.중부내륙.서부남해안'), '전남서해안 전남중부내륙 광주 전남서부남해안');
  assert.equal(t('전남광주(서해안, 남동부 제외)'), '전남-서해안+남동부 광주');
  assert.equal(t('전남광주(중부내륙 제외)'), '전남-중부내륙');
  assert.equal(t('전북(서해안과 남부내륙 제외)'), '전북-서해안+남부내륙');
  assert.equal(t('충남권북부, 충북중.북부'), '충남북부 세종 충북중부 충북북부');
  assert.equal(t('광주.전남서부'), '광주 전남서부');
  // '중.남부'의 '중'은 뒤 말의 끝을 빌린다. 그 밖의 말은 그대로
  assert.equal(t('강원중.남부내륙.산지'), '강원중부내륙 강원남부내륙 강원산지');
  assert.equal(t('강원영서.영동'), '강원영서 강원영동');
});

test('"많은 곳"이 여럿이어도 본 구간 숫자에 안 섞인다', () => {
  const { parseBulletin } = parserContext();
  const [, line] = TODAY, gs = plain(parseBulletin(line));
  assert.equal(gs[0].labelTxt, '5~15');
  assert.match(gs[0].regionText, /전라서해안 30⬆.*전북남부내륙 20⬆/);
  assert.equal(gs.filter((g) => g.many).length, 0, '많은 곳을 합치면 본 구간 전체라 덧칠하지 않는다');
  const [base, a, b, c] = plain(parseBulletin('- (전라권) 광주.전남: 50~100mm(많은 곳 전남동부남해안 200mm 이상, 전남서부남해안, 지리산부근 150mm 이상)'));
  assert.equal(base.labelTxt, '50~100');
  assert.deepEqual([a.labelTxt, a.tokens.length, b.labelTxt, b.tokens.map((t) => t.dir).join()], ['200⬆', 1, '150⬆', '서부남해안,지리산부근']);
  assert.equal(c, undefined);
});
