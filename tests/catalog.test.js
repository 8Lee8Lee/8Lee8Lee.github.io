import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildCatalog, validateCatalog, parseCSV, numeric, filterItems, tierMembership, resolveTierId, priceSummary, escapeHtml, categoryCode, categoryName, CATEGORY_LABELS, parseTierSheet, tierText, tierLead} from '../assets/catalog.js';

const headers = ['', '활성화', '코드', '제작일', '번호', '분류', '항목명', '설명', '과금 방식', '최소 단위', '단가 (원)', '혜택 적용', '혜택 할인액 (원)'];
const row = (code, n, title, price = 1000000, billing = 'ONE_TIME') => ['', 1, code, 261210, n, '아마존', title, '설명', billing, '', price, 0, ''];
const S1 = '261210-001-S-AMZ', S2 = '261210-002-S-AMZ', P1 = '261210-001-P-AMZ', T1 = '261210-001-T', T2 = '261210-002-T';
function fixture() {
  const service = row(S1, 1, '서비스 A', 2000000), fee = row(S2, 2, '성공 수수료', '총매출 * 3%', 'PERFORMANCE');
  const member = [...service]; member[11] = 1; member[12] = -2000000;
  const pack = row(P1, 1, '운영 패키지', 10000000, 'MONTHLY');
  const tierPack = [...pack]; tierPack[11] = 1; tierPack[12] = -2000000;
  return {
    SERVICE: [headers, service, fee],
    '[M]PACKAGE': [headers.slice(0,11), pack.slice(0,11)],
    PACKAGE: [[...headers, '운영 패키지'], [...member, 1], [...fee, 0]],
    '[M]TIER': [['', '활성화', '코드', '제작일', '번호', '티어명', '설명'], ['', 1, T1, 261210, 1, 'Master', ''], ['', 1, T2, 261210, 2, 'Beginner', '']],
    TIER: [[...headers, 'TYPE', 'Master', 'Beginner'], [...tierPack, 'PACKAGE', 1, 0], [...member, 'SERVICE', 0, 1], [...fee, 'SERVICE', 1, 1]],
  };
}

test('real snapshot validates references, prices and active membership without fixed counts', () => {
  const snapshot = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
  assert.equal(validateCatalog(snapshot), snapshot);
  assert.ok(snapshot.services.every(s => s.type === 'SERVICE'));
  assert.ok(snapshot.packages.every(p => p.type === 'PACKAGE'));
  assert.ok(snapshot.services.every(s => !('memo' in s) && !('originalQuote' in s)));
});

test('items and tiers are keyed by their unique code, not by number', () => {
  const c = buildCatalog(fixture());
  assert.equal(c.services[0].id, S1);
  assert.equal(c.packages[0].id, P1);
  assert.deepEqual(c.tiers.map(t => t.id), [T1, T2]);
  assert.deepEqual(c.tiers.map(t => t.name), ['Master', 'Beginner']);
});

test('package benefit flows into TIER once, and standalone benefit is independent', () => {
  const c = buildCatalog(fixture());
  assert.equal(c.services[0].netPrice, 2000000);
  assert.equal(c.packages[0].discount, -2000000);
  assert.equal(c.packages[0].netPrice, 8000000);
  assert.equal(c.assignments.find(a => a.itemId === P1).netPrice, 8000000);
  assert.equal(priceSummary(c.packages[0]).text, '800만원');
  assert.equal(priceSummary(c.packages[0]).unit, '/ 월');
});

test('mixed numeric and formula-like text prices preserve percentages and unknown amounts', () => {
  const src = fixture(); src.SERVICE[1][10] = '';
  const c = buildCatalog(src);
  assert.equal(c.services[0].price, null);
  assert.equal(priceSummary(c.services[0]).text, '별도 문의');
  assert.equal(priceSummary(c.services[1]).text, '총매출 * 3%');
  src.SERVICE[1][10] = '0';
  assert.equal(priceSummary(buildCatalog(src).services[0]).text, '0원');
  assert.equal(numeric('-₩2,000,000'), -2000000);
});

test('inactive services, packages and tiers are excluded through inherited relationships', () => {
  const src = fixture(); src.SERVICE[2][1] = 0; src['[M]TIER'][2][1] = 0;
  const c = buildCatalog(src);
  assert.equal(c.services.length, 1); assert.equal(c.tiers.length, 1);
  assert.equal(c.assignments.length, 2);
  const src2 = fixture(); src2['[M]PACKAGE'].push(row('261210-002-P-AMZ', 2, '숨김 패키지').slice(0,11)); src2['[M]PACKAGE'][2][1] = 0;
  assert.equal(buildCatalog(src2).packages.length, 1);
});

test('tier inheritance follows packages, without adding duplicate direct quantities', () => {
  const c = buildCatalog(fixture());
  assert.equal(tierMembership(c, S1, T1).direct, 0);
  assert.equal(tierMembership(c, S1, T1).via[0].title, '운영 패키지');
  assert.equal(tierMembership(c, S1, T2).direct, 1);
  assert.equal(tierMembership(c, S1, T2).via.length, 0);
  assert.equal(filterItems(c, {tier: T1}).length, 2);
  assert.equal(filterItems(c, {view: 'tiers'})[0].type, 'PACKAGE');
});

test('relationship quantities are preserved, not silently reduced to binary', () => {
  const src = fixture(); src.PACKAGE[1][13] = 2; src.TIER[1][12] = -4000000; src.TIER[1][14] = 3;
  for (const t of [src['[M]PACKAGE'][1], src.PACKAGE[1], src.TIER[1]]) t[8] = 'ONE_TIME'; // 개수를 쓸 수 있는 일회성 패키지
  const c = buildCatalog(src);
  assert.equal(c.packages[0].netPrice, 6000000);
  assert.equal(tierMembership(c, S1, T1).via[0].quantity, 6);
});

test('TIER 칸의 숫자는 그 티어가 제안하는 개수다. 월 정액·성과 수수료·SKU 연동 항목은 0 또는 1만 쓸 수 있다', () => {
  // 일회성·단위당 항목은 개수를 그대로 받는다
  let src = fixture(); src.TIER[2][14] = 40; // 서비스 A (일회성) 를 Master 티어에 40개
  assert.equal(buildCatalog(src).assignments.find(a => a.itemId === S1).quantities[0], 40);
  // 월 정액 패키지·성과 수수료 항목은 개수가 아니라 계약 기간을 따르므로 2 이상이면 막는다
  src = fixture(); src.TIER[1][14] = 3;
  assert.throws(() => buildCatalog(src), /월 정액·성과 수수료 항목은 TIER에 0 또는 1만/);
  src = fixture(); src.TIER[3][14] = 2; // 성공 수수료 (PERFORMANCE)
  assert.throws(() => buildCatalog(src), /월 정액·성과 수수료 항목은 TIER에 0 또는 1만/);
  // SKU 연동 항목
  src = fixture(); src.SERVICE[1][6] = 'ThumbNail 디자인'; src.PACKAGE[1][6] = 'ThumbNail 디자인'; src.TIER[2][6] = 'ThumbNail 디자인';
  for (const t of [src.SERVICE[1], src.PACKAGE[1], src.TIER[2]]) t[8] = 'PER_UNIT';
  src.TIER[2][14] = 5;
  assert.throws(() => buildCatalog(src), /SKU 연동 항목은 TIER에 0 또는 1만/);
  src.TIER[2][14] = 1; assert.ok(buildCatalog(src));
});

test('the same number in different categories is allowed when codes differ', () => {
  const src = fixture();
  const other = row('261210-001-S-TT', 1, '틱톡 서비스', 500000); other[5] = '틱톡';
  src.SERVICE.push(other);
  const c = buildCatalog(src);
  assert.equal(c.services.length, 3);
  assert.equal(c.services.find(s => s.id === '261210-001-S-TT').title, '틱톡 서비스');
});

test('a TIER row whose TYPE does not match the code owner fails', () => {
  const src = fixture(); src.TIER[2][13] = 'PACKAGE';
  assert.throws(() => buildCatalog(src), /TYPE과 코드/);
});

test('패키지 혜택은 TIER 패키지 행의 값을 그대로 쓰고, 구성 서비스 혜택의 합과 달라도 된다 (기본 포함 항목)', () => {
  const src = fixture(); // 구성 서비스 혜택 합 = −2,000,000
  const same = buildCatalog(src).packages[0];
  assert.deepEqual([same.discount, same.netPrice], [-2000000, 8000000]);
  const flat = fixture(); flat.TIER[1][12] = -400000; // 기본 포함 항목이 있어도 패키지 혜택은 40만원만
  const pack = buildCatalog(flat).packages[0];
  assert.deepEqual([pack.discount, pack.netPrice], [-400000, 9600000]);
  assert.equal(buildCatalog(flat).assignments.find(a => a.itemId === P1).discount, -400000);
  assert.equal(pack.components.length, 1, '포함된 서비스 목록은 그대로');
  const none = fixture(); none.TIER[1][12] = 0; none.TIER[1][11] = 0; // 혜택 없음도 허용
  assert.equal(buildCatalog(none).packages[0].discount, 0);
});

test('패키지 단가가 [M]PACKAGE 와 TIER 에서 다르거나, 혜택이 잘못된 값이면 실패한다', () => {
  let src = fixture(); src.TIER[1][10] = 9000000;
  assert.throws(() => buildCatalog(src), /패키지 단가가 서로 달라요/);
  src = fixture(); src.TIER[1][12] = 400000; // 양수
  assert.throws(() => buildCatalog(src), /0 이하/);
  src = fixture(); src.TIER[1][12] = -20000000; // 단가보다 큼
  assert.throws(() => buildCatalog(src), /단가보다 큽니다/);
});

test('duplicate or blank codes, missing headers and invalid relationships fail closed', () => {
  let src = fixture(); src.SERVICE.push([...src.SERVICE[1]]);
  assert.throws(() => buildCatalog(src), /코드 중복/);
  src = fixture(); src.SERVICE[1][2] = '';
  assert.throws(() => buildCatalog(src), /코드가 비어/);
  src = fixture(); src.PACKAGE[0][13] = '다른 이름';
  assert.throws(() => buildCatalog(src), /열이 없습니다/);
  src = fixture(); src.TIER[1][14] = -1;
  assert.throws(() => buildCatalog(src), /수량/);
  src = fixture(); src.TIER[1][13] = 'UNKNOWN';
  assert.throws(() => buildCatalog(src), /TYPE/);
});

test('a negative discount requires its benefit flag and cannot exceed the base price', () => {
  let src = fixture(); src.SERVICE[1][12] = -2000000;
  assert.equal(buildCatalog(src).services[0].discount, 0);
  src.SERVICE[1][11] = 1; src.SERVICE[1][12] = -3000000;
  assert.throws(() => buildCatalog(src), /단가보다/);
  src = fixture(); src.SERVICE[1][11] = 1; src.SERVICE[1][12] = 1000000;
  assert.throws(() => buildCatalog(src), /0 이하/);
});

test('cost and contract text is not converted to free service pricing', () => {
  const src = fixture(); src.SERVICE[1][8] = 'AT_COST'; src.SERVICE[1][10] = '실비';
  assert.equal(priceSummary(buildCatalog(src).services[0]).text, '실비');
  src.SERVICE[1][8] = 'CUSTOM'; src.SERVICE[1][10] = '별도 계약';
  assert.equal(priceSummary(buildCatalog(src).services[0]).text, '별도 계약');
});

test('CSV keeps Korean text, commas, escaped quotes, multiline descriptions and trailing blanks', () => {
  assert.deepEqual(parseCSV('\uFEFF코드,설명,금액\r\n1,"줄1\n줄2 ""인용""","₩2,000,000"\r\n2,끝,'), [['코드','설명','금액'],['1','줄1\n줄2 "인용"','₩2,000,000'],['2','끝','']]);
  assert.throws(() => parseCSV('"닫히지 않음'), /따옴표/);
});

test('categories, package member search and HTML escaping are supported', () => {
  const c = buildCatalog(fixture());
  assert.equal(filterItems(c, {view: 'packages', query: '서비스 a'}).length, 1);
  assert.equal(filterItems(c, {category: '틱톡'}).length, 0);
  assert.equal(escapeHtml('<img onerror="x">&'), '&lt;img onerror=&quot;x&quot;&gt;&amp;');
});


test('spreadsheet formula errors are rejected before publication', () => {
  const src = fixture(); src.SERVICE[1][10] = '#REF!';
  assert.throws(() => buildCatalog(src), /수식 오류/);
});

test('home Tier N links resolve to the Nth tier, a tier name or a tier code', () => {
  const c = buildCatalog(fixture());
  assert.equal(resolveTierId(c, '1'), T1);
  assert.equal(resolveTierId(c, '2'), T2);
  assert.equal(resolveTierId(c, 'beginner'), T2);
  assert.equal(resolveTierId(c, T1), T1);
  assert.equal(resolveTierId(c, '9'), 'all');
  assert.equal(resolveTierId(c, ''), 'all');
});

test('category codes are shown to clients as Korean names, for codes and for old Korean values alike', () => {
  assert.deepEqual(Object.values(CATEGORY_LABELS).sort(), ['기타', '메타', '쇼피파이', '시딩', '아마존', '전략', '콘텐츠', '틱톡'].sort());
  for (const [code, name] of Object.entries(CATEGORY_LABELS)) {
    assert.equal(categoryName(code), name);
    assert.equal(categoryName(name), name);
    assert.equal(categoryCode(name), code);
    assert.equal(categoryCode(code.toLowerCase()), code);
  }
  assert.equal(categoryCode('알 수 없는 분류'), 'ETC');
  assert.equal(categoryCode('알 수 없는 분류', null), '알 수 없는 분류'); // null 이면 적힌 글자 그대로 (새 분류가 생겨도 목록에서 사라지지 않음)
  assert.equal(categoryName('알 수 없는 분류'), '알 수 없는 분류'); // 모르는 값은 그대로 보여 줘요 (코드로 바꾸지 않음)
});

test('searching and filtering by category work with the code or the Korean name', () => {
  const c = buildCatalog(fixture());
  const total = filterItems(c, {view: 'tiers'}).length;
  assert.ok(total > 0);
  for (const key of ['AMZ', '아마존']) {
    assert.equal(filterItems(c, {view: 'tiers', category: key}).length, total);
    assert.equal(filterItems(c, {view: 'tiers', query: key}).length, total);
  }
  assert.equal(filterItems(c, {view: 'tiers', category: 'META'}).length, 0);
});

test('tier names and descriptions come from the [M]TIER sheet, with default wording only when the sheet is blank', () => {
  const rows = [['', '활성화', '코드', '제작일', '번호', '티어명', '설명'], ['', 1, T1, 261210, 1, 'Master', '시트에 적은 설명'], ['', 1, T2, 261210, 2, 'Beginner', ''], ['', 0, '261210-003-T', 261210, 3, 'Pro', '꺼진 티어']];
  const tiers = parseTierSheet(rows);
  assert.deepEqual(tiers.map(t => t.name), ['Master', 'Beginner']);
  assert.equal(tierText('Master', tiers[0].description), '시트에 적은 설명');
  assert.ok(tierText('Beginner', tiers[1].description).length > 0);
  assert.equal(tierText('Beginner', ''), tierText('Beginner'));
  assert.ok(tierLead('Pro') && !/\d/.test(tierLead('Pro')), '카드 제목에 숫자(Tier N)가 없어요');
  assert.equal(tierText('이름없음', ''), '');
});

// ───────── DISCOUNT 탭 (수량·기간 할인, 선택) ─────────
const DISCOUNT_HEAD = ['', '활성화', '코드', '항목명', '이상', '할인율 (%)', '메모'];
const rule = (code, title, from, rate, active = 1, memo = '') => ['', active, code, title, from, rate, memo];

test('DISCOUNT 탭이 없거나 헤더가 다르면 수량 할인은 없고 견적은 그대로 만들어진다', () => {
  assert.deepEqual(buildCatalog(fixture()).volumeRules, []);
  assert.deepEqual(buildCatalog({...fixture(), DISCOUNT: null}).volumeRules, []);
  // 존재하지 않는 탭 이름을 gviz 에 물으면 첫 번째 시트가 올 수 있어요 → 다른 헤더는 '탭 없음'으로 봐요
  assert.deepEqual(buildCatalog({...fixture(), DISCOUNT: fixture().SERVICE}).volumeRules, []);
});

test('DISCOUNT 탭: 코드 하나에 구간 여러 줄, 5 와 5% 는 같고, 쓰지 않는 줄은 건너뛴다', () => {
  const c = buildCatalog({...fixture(), DISCOUNT: [DISCOUNT_HEAD,
    rule(S1, '서비스 A', 100, '10%', 1, '대량'), rule(S1, '서비스 A', 40, 5), rule(S1, '서비스 A', 60, 8, 0), [], rule(P1, '', 12, '15%')]});
  assert.deepEqual(c.volumeRules.map(r => [r.code, r.from, r.rate]), [[P1, 12, 15], [S1, 40, 5], [S1, 100, 10]]);
  assert.equal(c.volumeRules.find(r => r.from === 100).note, '대량');
  assert.equal(validateCatalog(c), c);
});

test('DISCOUNT 할인율: 5, 5%, 0.05 는 모두 5% 로 읽는다 (구글 시트가 퍼센트 칸을 0.05 로 내보내도 괜찮아요)', () => {
  const rateOf = value => buildCatalog({...fixture(), DISCOUNT: [DISCOUNT_HEAD, rule(S1, '서비스 A', 40, value)]}).volumeRules[0].rate;
  for (const value of [5, '5', '5%', ' 5 % ', 0.05, '0.05']) assert.equal(rateOf(value), 5, `${value}`);
  assert.equal(rateOf('0.1'), 10); assert.equal(rateOf(0.075), 7.5); assert.equal(rateOf(0.07), 7, '부동소수점 찌꺼기(7.000000000000001)가 남지 않아요');
  assert.equal(rateOf('0.5%'), 0.5, '퍼센트 기호가 있으면 그대로 0.5%'); assert.equal(rateOf(12.5), 12.5);
  // 한 탭 안에서 섞어 적어도 구간 순서 검사는 같은 기준(퍼센트)으로 해요
  assert.throws(() => buildCatalog({...fixture(), DISCOUNT: [DISCOUNT_HEAD, rule(S1, '', 40, 0.05), rule(S1, '', 100, 3)]}), /낮아요/);
  assert.deepEqual(buildCatalog({...fixture(), DISCOUNT: [DISCOUNT_HEAD, rule(S1, '', 40, 0.05), rule(S1, '', 100, '0.1')]}).volumeRules.map(r => r.rate), [5, 10]);
});

test('DISCOUNT 탭의 잘못된 값은 조용히 넘기지 않고 오류로 멈춘다', () => {
  const build = rows => buildCatalog({...fixture(), DISCOUNT: [DISCOUNT_HEAD, ...rows]});
  assert.throws(() => build([rule('없는-코드', '', 40, 5)]), /없는 코드/);
  assert.throws(() => build([rule(S1, '다른 이름', 40, 5)]), /항목명/);
  assert.throws(() => build([rule(S1, '', 1, 5)]), /2 이상의 정수/);
  assert.throws(() => build([rule(S1, '', 'ㅇ', 5)]), /2 이상의 정수/);
  assert.throws(() => build([rule(S1, '', 40, 100)]), /100보다 작은/);
  assert.throws(() => build([rule(S1, '', 40, 0)]), /0보다 큰|0보다 크고/);
  assert.throws(() => build([rule(S1, '', 40, '0%')]), /0보다 크고/);
  assert.throws(() => build([rule(S1, '', 40, '5퍼')]), /할인율/);
  assert.throws(() => build([rule(S1, '', 40, '')]), /할인율/);
  assert.throws(() => build([rule(S1, '', 40, 5), rule(S1, '', 40, 6)]), /두 번/);
  assert.throws(() => build([rule(S1, '', 40, 5), rule(S1, '', 100, 3)]), /낮아요/);
  assert.throws(() => build([rule(S1, '', 40, 5, 'x')]), /0 또는 1/);
  assert.throws(() => build([rule(S1, '', '#REF!', 5)]), /수식 오류/);
});

test('옛 저장본(수량 할인 항목이 없는 JSON)도 그대로 열리고, 잘못된 수량 할인은 거부한다', () => {
  const c = buildCatalog(fixture()); const old = {...c}; delete old.volumeRules;
  assert.equal(validateCatalog(old), old);
  assert.throws(() => validateCatalog({...c, volumeRules: [{code: 'nope', from: 5, rate: 5}]}), /수량 할인/);
  assert.throws(() => validateCatalog({...c, volumeRules: [{code: S1, from: 5, rate: 120}]}), /수량 할인/);
});
