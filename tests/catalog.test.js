import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {projectedRowsToServices, groupServices, filterGroups, priceSummary, tierStatus, escapeHtml} from '../assets/catalog.js';

const snapshot = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const services = snapshot.services;
const groups = groupServices(services);

test('all real source rows remain uniquely addressable and internal notes are absent', () => {
  assert.equal(services.length, new Set(services.map(s => s.id)).size);
  assert.ok(services.length > 100);
  assert.ok(services.every(s => s.tiers.length === 5));
  assert.ok(!JSON.stringify(snapshot).includes('롯데홈쇼핑'));
  assert.ok(services.every(s => !('memo' in s) && !('originalQuote' in s)));
});

test('unknown prices are distinct from zero and new prices take precedence', () => {
  const row = ['ZZ-01','테스트','운영','서비스','','','월 정액','월','2,000,000','','','','','포함','','','','','0'];
  assert.equal(projectedRowsToServices([row])[0].price, 0);
  row[18] = '';
  assert.equal(projectedRowsToServices([row])[0].price, 2000000);
  row[8] = '';
  const missing = projectedRowsToServices([row])[0];
  assert.equal(missing.price, null);
  assert.equal(priceSummary([missing]).text, '별도 문의');
});

test('monthly pricing and per-unit pricing retain their units', () => {
  const amazon = groups.find(g => g.id === 'AM-07');
  assert.equal(priceSummary(amazon.options).text, '100–500만원');
  assert.equal(priceSummary(amazon.options).unit, '/ 월');
  assert.equal(priceSummary(services.filter(s => s.id === 'CT-11')).unit, '/ 건');
  assert.equal(priceSummary(services.filter(s => s.id === 'AM-12')).unit, '/ 국가·월');
});

test('separate advertising channels are not treated as mutually exclusive price options', () => {
  const advertising = groups.filter(g => g.id.startsWith('AD-03:'));
  assert.equal(advertising.length, 5);
  const meta = advertising.find(g => g.id === 'AD-03:Meta');
  assert.equal(priceSummary(meta.options).text, '10–15%');
  assert.equal(priceSummary(meta.options).note, '광고비');
});

test('parent-included, actual costs and separate contracts are not shown as free', () => {
  assert.equal(priceSummary(services.filter(s => s.id === 'AM-05')).text, '상위 서비스에 포함');
  assert.equal(priceSummary(services.filter(s => s.id === 'US-05')).text, '실비 별도');
  assert.equal(priceSummary(services.filter(s => s.id === 'PT-01')).text, '별도 협의');
  assert.equal(priceSummary(services.filter(s => s.id === 'IF-03-1')).text, '실비 + 10%');
});

test('tier filtering preserves only the options actually assigned to the selected tier', () => {
  const matched = filterGroups(groups, {category: '아마존', tier: '5', query: '수수료'});
  assert.equal(matched.length, 1);
  assert.equal(matched[0].options.length, 1);
  assert.equal(matched[0].options[0].id, 'AM-19-3');
  assert.equal(priceSummary(matched[0].options).text, '3%');
});

test('optional tier rows remain choices rather than guaranteed included services', () => {
  assert.equal(tierStatus(groups.find(g => g.id === 'ST-01').options, 1), '선택');
  assert.equal(tierStatus(groups.find(g => g.id === 'ST-03').options, 1), '제공');
  assert.equal(tierStatus(groups.find(g => g.id === 'TT-03').options, 5), '');
});

test('search is case insensitive and supports source codes', () => {
  assert.equal(filterGroups(groups, {query: 'ct-11'})[0].title, 'UGC 콘텐츠 제작');
  assert.ok(filterGroups(groups, {query: 'shopify'}).length > 0);
  assert.equal(filterGroups(groups, {query: '결과없는검색어'}).length, 0);
});

test('externally edited sheet content is escaped before display', () => {
  assert.equal(escapeHtml('<img onerror="x">&'), '&lt;img onerror=&quot;x&quot;&gt;&amp;');
});

test('duplicate codes fail closed instead of silently overwriting prices', () => {
  const row = ['ZZ-01','분류','운영','서비스','','','일회성','1회',10000];
  assert.throws(() => projectedRowsToServices([row, row]), /중복/);
});
