import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildCatalog, validateCatalog, parseCSV, numeric, filterItems, tierMembership, priceSummary, escapeHtml} from '../assets/catalog.js';

const headers = ['', '활성화', '코드', '제작일', '번호', '분류', '항목명', '설명', '과금 방식', '최소 단위', '단가 (원)', '혜택 적용', '혜택 할인액 (원)'];
const row = (n, title, price = 1000000, billing = 'ONE_TIME') => ['', 1, '', 261210, n, '아마존', title, '설명', billing, '', price, 0, ''];
function fixture() {
  const service = row(1, '서비스 A', 2000000), fee = row(2, '성공 수수료', '총매출 * 3%', 'PERFORMANCE');
  const member = [...service]; member[11] = 1; member[12] = -2000000;
  const pack = row(1, '운영 패키지', 10000000, 'MONTHLY');
  const tierPack = [...pack]; tierPack[11] = 1; tierPack[12] = -2000000;
  return {
    SERVICE: [headers, service, fee],
    '[M]PACKAGE': [headers.slice(0,11), pack.slice(0,11)],
    PACKAGE: [[...headers, '운영 패키지'], [...member, 1], [...fee, 0]],
    '[M]TIER': [['', '활성화', '코드', '제작일', '번호', '티어명', '설명'], ['', 1, '', 261210, 1, 'Master', ''], ['', 1, '', 261210, 2, 'Beginner', '']],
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

test('same number in SERVICE and PACKAGE is distinct; blank codes are supported', () => {
  const c = buildCatalog(fixture());
  assert.equal(c.services[0].id, 'service-1');
  assert.equal(c.packages[0].id, 'package-1');
  assert.deepEqual(c.tiers.map(t => t.name), ['Master', 'Beginner']);
});

test('package benefit flows into TIER once, and standalone benefit is independent', () => {
  const c = buildCatalog(fixture());
  assert.equal(c.services[0].netPrice, 2000000);
  assert.equal(c.packages[0].discount, -2000000);
  assert.equal(c.packages[0].netPrice, 8000000);
  assert.equal(c.assignments.find(a => a.itemId === 'package-1').netPrice, 8000000);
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
  const src2 = fixture(); src2['[M]PACKAGE'].push(row(2, '숨김 패키지').slice(0,11)); src2['[M]PACKAGE'][2][1] = 0;
  assert.equal(buildCatalog(src2).packages.length, 1);
});

test('tier inheritance follows packages, without adding duplicate direct quantities', () => {
  const c = buildCatalog(fixture());
  assert.equal(tierMembership(c, 'service-1', '1').direct, 0);
  assert.equal(tierMembership(c, 'service-1', '1').via[0].title, '운영 패키지');
  assert.equal(tierMembership(c, 'service-1', '2').direct, 1);
  assert.equal(tierMembership(c, 'service-1', '2').via.length, 0);
  assert.equal(filterItems(c, {tier: '1'}).length, 2);
  assert.equal(filterItems(c, {view: 'tiers'})[0].type, 'PACKAGE');
});

test('relationship quantities are preserved, not silently reduced to binary', () => {
  const src = fixture(); src.PACKAGE[1][13] = 2; src.TIER[1][12] = -4000000; src.TIER[1][14] = 3;
  const c = buildCatalog(src);
  assert.equal(c.packages[0].netPrice, 6000000);
  assert.equal(tierMembership(c, 'service-1', '1').via[0].quantity, 6);
});

test('stale formula results fail rather than presenting a misleading discount', () => {
  const src = fixture(); src.TIER[1][12] = 0;
  assert.throws(() => buildCatalog(src), /수식 갱신/);
});

test('duplicate numbers, missing headers and invalid relationships fail closed', () => {
  let src = fixture(); src.SERVICE.push([...src.SERVICE[1]]);
  assert.throws(() => buildCatalog(src), /중복/);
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
