import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateCatalog} from '../assets/catalog.js';
import * as core from '../assets/custom-quote-core.js';
import {buildQuoteXlsx, buildQuoteSheet} from '../assets/quote-sheet.js';
import {zipStore, columnLetter, columnIndex, splitRef, excelDate} from '../assets/xlsx.js';

const priced = (id, title, category, billing, price, extra = {}) => ({id, code: id, type: 'SERVICE', title, category, description: '', billing, minimum: '', price: typeof price === 'number' ? price : null, priceText: typeof price === 'number' ? '' : price, benefitApplied: false, discount: 0, netPrice: typeof price === 'number' ? price : null, ...extra});
const services = [
  priced('S-ST', '전담 운영팀', 'ST', 'MONTHLY', 1000000),
  priced('S-AMZ-FEE', 'Amazon 성공 수수료', 'AMZ', 'PERFORMANCE', '총매출 * 5%'),
  priced('S-AMZ-THUMB', 'Amazon ThumbNail 디자인', 'AMZ', 'PER_UNIT', 1000000),
  priced('S-AMZ-ADD', 'Amazon 신규 국가 추가', 'AMZ', 'PER_UNIT', 500000),
  priced('S-SD-EDIT', '광고용 영상 소재 편집', 'SD', 'PER_UNIT', 200000, {minimum: '20'}),
  priced('S-SD-COST', 'Macro 인플루언서', 'SD', 'AT_COST', '실비'),
  priced('S-META-OPS', 'Meta 광고 운영', 'META', 'MONTHLY', 2000000),
  priced('S-TT-SNS', 'TikTok 브랜드 SNS 운영', 'TT', 'MONTHLY', 1000000, {minimum: '30'}),
  priced('S-SHP-PLAN', 'Shopify 스토어 기획', 'SHP', 'ONE_TIME', 2000000),
  priced('S-INC', '포함 항목', 'ST', 'ONE_TIME', '운영비에 포함'),
];
const pkg = {id: 'P-AMZ-OPS', code: 'P-AMZ-OPS', type: 'PACKAGE', title: '아마존 종합 운영', category: 'AMZ', description: '', billing: 'MONTHLY', minimum: '1', price: 10000000, priceText: '', benefitApplied: true, discount: -2000000, netPrice: 8000000, components: [{serviceId: 'S-AMZ-THUMB', quantity: 2, price: 1000000, priceText: '', benefitApplied: false, discount: 0, netPrice: 1000000}]};
// 티어 순서: Master, Pro, Starter, Beginner, Option
const assign = (itemId, quantities, item) => ({itemId, price: item.price, priceText: item.priceText, benefitApplied: item.benefitApplied, discount: item.discount, netPrice: item.netPrice, quantities});
const byId = Object.fromEntries([...services, pkg].map(i => [i.id, i]));
const catalog = {
  version: 2, updatedAt: '2026-12-10T00:00:00.000Z', services, packages: [pkg],
  tiers: ['Master', 'Pro', 'Starter', 'Beginner', 'Option'].map((name, i) => ({id: `T${i}`, name, description: ''})),
  assignments: [
    assign('P-AMZ-OPS', [1, 1, 1, 0, 0], pkg), assign('S-ST', [1, 1, 0, 0, 0], byId['S-ST']), assign('S-AMZ-FEE', [1, 1, 1, 0, 0], byId['S-AMZ-FEE']),
    assign('S-AMZ-THUMB', [1, 0, 1, 1, 0], byId['S-AMZ-THUMB']), assign('S-SD-EDIT', [1, 1, 1, 0, 0], byId['S-SD-EDIT']), assign('S-SD-COST', [1, 0, 0, 0, 0], byId['S-SD-COST']),
    assign('S-META-OPS', [1, 1, 0, 0, 1], byId['S-META-OPS']), assign('S-TT-SNS', [1, 0, 0, 0, 0], byId['S-TT-SNS']), assign('S-SHP-PLAN', [1, 1, 0, 0, 0], byId['S-SHP-PLAN']),
    assign('S-INC', [1, 0, 0, 0, 0], byId['S-INC']),
  ],
};
const pick = (state, platform, tier) => core.pickTier(state, platform, tier);
const withPlatforms = (...ids) => ids.reduce((s, id) => core.togglePlatform(s, id), core.newState());

test('the fixture catalog is valid', () => { assert.equal(validateCatalog(catalog), catalog); });

test('채널마다 구성을 고른다: 고른 채널만, 각자의 단계로', () => {
  let state = withPlatforms('TT', 'AMZ'); // 선택 순서와 상관없이 Amazon → Meta → Shopify → TikTok 순서
  assert.deepEqual(state.platforms, ['AMZ', 'TT']);
  assert.equal(core.allDecided(state), false);
  state = pick(pick(state, 'AMZ', 'Pro'), 'TT', 'Beginner');
  assert.equal(core.allDecided(state), true);
  assert.deepEqual({AMZ: core.pickedTier(state, 'AMZ'), TT: core.pickedTier(state, 'TT')}, {AMZ: 'Pro', TT: 'Beginner'});
  assert.equal(core.commonTier(state), 'Pro');
  assert.equal(core.pickTier(state, 'META', 'Pro'), state, '고르지 않은 채널은 그대로');
  assert.equal(core.pickTier(state, 'AMZ', 'Option'), state, '없는 단계는 그대로');
  state = core.togglePlatform(state, 'TT');
  assert.deepEqual(state.platforms, ['AMZ']);
  assert.equal(state.picks.TT, undefined);
  assert.equal(core.allDecided(core.clearPick(state, 'AMZ')), false);
});
test('quote lines come from each platform\'s own tier; shared items follow the highest tier; Option is ignored', () => {
  const state = pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', 'Starter'), 'META', 'Pro');
  const quote = core.buildQuote(catalog, state);
  assert.deepEqual(quote.tiers, {AMZ: 'Starter', META: 'Pro', COMMON: 'Pro'});
  const owners = Object.fromEntries(quote.lines.map(l => [l.itemId, l.owner]));
  assert.deepEqual(owners, {'S-ST': 'COMMON', 'P-AMZ-OPS': 'AMZ', 'S-AMZ-FEE': 'AMZ', 'S-AMZ-THUMB': 'AMZ', 'S-SD-EDIT': 'COMMON', 'S-META-OPS': 'META'});
  assert.ok(!quote.lines.some(l => l.itemId === 'S-TT-SNS' || l.itemId === 'S-SHP-PLAN'), '고르지 않은 플랫폼은 견적에 없음');
});

test('a platform whose tier has no matching items is reported instead of silently dropped', () => {
  const state = pick(withPlatforms('META'), 'META', 'Beginner');
  const quote = core.buildQuote(catalog, state);
  assert.deepEqual(quote.empty, [{owner: 'META', label: 'Meta', tier: 'Beginner'}]);
  assert.equal(quote.lines.length, 0);
  assert.equal(quote.totals.total, 0);
});

test('Beginner/Starter have no Meta·Shopify·TikTok services on purpose: platformServiceCount reports it', () => {
  assert.equal(core.platformServiceCount(catalog, 'META', 'Beginner'), 0);
  assert.equal(core.platformServiceCount(catalog, 'META', 'Starter'), 0);
  assert.ok(core.platformServiceCount(catalog, 'AMZ', 'Beginner') > 0);
  assert.ok(core.platformServiceCount(catalog, 'META', 'Pro') > 0);
});

test('descriptions, package components and benefit notes never reach the quote or the workbook', () => {
  const described = {...catalog,
    services: catalog.services.map(sv => ({...sv, description: `설명문-${sv.id}\n둘째 줄`})),
    packages: [{...pkg, description: '패키지 설명문'}]};
  const state = pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
  const quote = core.buildQuote(described, state);
  assert.ok(quote.lines.length > 0);
  assert.ok(quote.lines.every(l => l.details === undefined));
  const sheet = readZip(buildQuoteXlsx(quote, {date: new Date(2026, 11, 10)}))['xl/worksheets/sheet1.xml'];
  assert.doesNotMatch(sheet, /설명문|패키지 설명문|구성:|혜택/);
  assert.match(sheet, /아마존 종합 운영/); // 이름은 그대로
});

test('quantities follow 계약 기간, SKU and 최소 단위', () => {
  let state = pick(withPlatforms('AMZ', 'TT'), 'AMZ', 'Master');
  state = pick(state, 'TT', 'Master');
  state = core.setMonths(core.setSku(state, 5), 12);
  const lines = Object.fromEntries(core.buildQuote(catalog, state).lines.map(l => [l.itemId, l]));
  assert.equal(lines['P-AMZ-OPS'].qty, 12); // 월 정액 = 개월수
  assert.equal(lines['S-AMZ-FEE'].qty, 12);
  assert.equal(lines['S-AMZ-THUMB'].qty, 5); // SKU 연동
  assert.equal(lines['S-AMZ-THUMB'].skuLinked, true);
  assert.equal(lines['S-SD-EDIT'].qty, 20); // 최소 단위 20
  assert.equal(lines['S-SD-EDIT'].step, 20);
  assert.equal(lines['S-TT-SNS'].qty, 12); // 월 항목은 최소 단위(30)가 있어도 개월수를 따름
  assert.equal(lines['S-TT-SNS'].monthlyMinimum, 30);
  assert.equal(lines['S-SD-COST'].qty, 1);
  assert.equal(core.setSku(state, 0).sku, 1); // 범위 보정 (SKU 는 1개부터)
  assert.equal(core.setMonths(state, 999).months, 36);
});

test('Pro and Master allow per-service quantity (snapped to 최소 단위), removing and adding; Starter and Beginner are fixed', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
  state = core.setQuantity(state, 'AMZ', 'S-SD-EDIT', 45); // 20 단위로 맞춰져 40
  state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 12);
  state = core.removeLine(state, 'AMZ', 'S-AMZ-FEE');
  state = core.addLine(state, 'AMZ', 'S-AMZ-ADD');
  let quote = core.buildQuote(catalog, state);
  const lines = Object.fromEntries(quote.lines.map(l => [l.itemId, l]));
  assert.equal(lines['P-AMZ-OPS'].qty, 12);
  assert.equal(lines['P-AMZ-OPS'].overridden, true);
  assert.equal(lines['S-SD-EDIT'].owner, 'COMMON');
  assert.equal(lines['S-SD-EDIT'].qty, 20, '공통 항목은 COMMON 소유라 AMZ 쪽 수정과 분리됨');
  assert.ok(!lines['S-AMZ-FEE'] && lines['S-AMZ-ADD'].added);
  assert.deepEqual(quote.removed.map(r => r.itemId), ['S-AMZ-FEE']);
  assert.ok(core.addableItems(catalog, state, quote).some(i => i.itemId === 'S-AMZ-FEE'), '뺀 항목은 다시 담을 수 있음');
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 45);
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'S-SD-EDIT').qty, 40);
  state = core.resetQuantity(state, 'COMMON', 'S-SD-EDIT');
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'S-SD-EDIT').qty, 20);

  const fixed = pick(withPlatforms('AMZ'), 'AMZ', 'Starter');
  let edited = core.removeLine(core.addLine(core.setQuantity(fixed, 'AMZ', 'P-AMZ-OPS', 9), 'AMZ', 'S-AMZ-ADD'), 'AMZ', 'S-AMZ-FEE');
  quote = core.buildQuote(catalog, edited);
  assert.ok(quote.lines.every(l => l.fixed), '고정 단계: 기본 서비스는 빼기·수량 변경 없음 (채널 몫으로 담은 건 무시돼요)');
  assert.ok(quote.lines.every(l => l.locked === (l.category !== 'SD')), '수량은 시딩(SD)만 바꿀 수 있어요');
  assert.equal(quote.lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 6);
  assert.ok(quote.lines.some(l => l.itemId === 'S-AMZ-FEE') && !quote.lines.some(l => l.itemId === 'S-AMZ-ADD'));
  // 고정 단계도 다른 서비스는 더 담을 수 있어요: 공통 보관함(EXTRA)에 담기고, 담은 줄은 바꾸고 뺄 수 있어요.
  const addable = core.addableItems(catalog, edited, quote);
  assert.ok(addable.length > 0 && addable.every(a => a.owner === 'EXTRA'));
  const extra = addable.find(a => a.itemId === 'S-AMZ-ADD');
  let grown = core.addLine(edited, extra.owner, extra.itemId);
  const added = core.buildQuote(catalog, grown).lines.find(l => l.itemId === 'S-AMZ-ADD');
  assert.ok(added && added.added && !added.fixed && !added.locked, '직접 담은 줄은 고정이 아니에요');
  assert.equal(core.buildQuote(catalog, grown).tiers.AMZ, 'Starter');
  grown = core.removeLine(grown, 'EXTRA', 'S-AMZ-ADD');
  assert.ok(!core.buildQuote(catalog, grown).lines.some(l => l.itemId === 'S-AMZ-ADD'));
  // 고정 티어에서도 상단 SKU·개월 입력은 반영됨
  assert.equal(core.buildQuote(catalog, core.setMonths(edited, 12)).lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 12);
});

test('edits made at one tier are discarded when the platform\'s tier changes', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
  state = core.removeLine(core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 12), 'AMZ', 'S-AMZ-FEE');
  state = pick(state, 'AMZ', 'Master'); // Pro → Master
  assert.equal(state.edits.AMZ, undefined);
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 6);
  const withEdit = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 4);
  assert.equal(pick(withEdit, 'AMZ', 'Master').edits.AMZ.qty['P-AMZ-OPS'], 4, '같은 단계로 다시 고르면 유지');
});

test('totals: 공급가액 counts numbers only, text prices are 별도 정산/포함, VAT is 10%', () => {
  const state = core.setMonths(pick(withPlatforms('AMZ'), 'AMZ', 'Master'), 6);
  const quote = core.buildQuote(catalog, state);
  const lines = Object.fromEntries(quote.lines.map(l => [l.itemId, l]));
  assert.equal(lines['S-AMZ-FEE'].amount, '별도 정산');
  assert.equal(lines['S-SD-COST'].amount, '별도 정산');
  assert.equal(lines['S-INC'].amount, '포함');
  assert.equal(lines['P-AMZ-OPS'].amount, 6 * 8000000); // 혜택 반영 단가 × 개월수
  assert.equal(lines['P-AMZ-OPS'].details, undefined, '견적 줄에는 설명 문구가 없음');
  assert.equal(lines['P-AMZ-OPS'].listPrice, 10000000);
  assert.equal(lines['P-AMZ-OPS'].discount, -2000000);
  const expected = 6 * 1000000 /* 전담팀 */ + 6 * 8000000 + 1 * 1000000 /* 썸네일(SKU 3) → 3 */ * 0 + 3 * 1000000 + 20 * 200000;
  assert.equal(quote.totals.supply, expected);
  assert.equal(quote.totals.vat, Math.round(expected * 0.1));
  assert.equal(quote.totals.total, expected + quote.totals.vat);
  assert.equal(quote.totals.hasSettlement, true);
  assert.equal(quote.sections.length, 1);
  assert.equal(quote.sections[0].title, '글로벌 마케팅');
});

test('Shopify items go to their own section of the quote sheet', () => {
  const state = pick(withPlatforms('AMZ', 'SHP'), 'AMZ', 'Pro');
  const quote = core.buildQuote(catalog, pick(state, 'SHP', 'Pro'));
  assert.deepEqual(quote.sections.map(s => s.title), ['글로벌 마케팅', '자사 웹사이트 (Shopify)']);
  assert.deepEqual(quote.sections[1].groups.map(g => g.category), ['SHP']);
});

test('category codes and legacy Korean names are the same category', () => {
  assert.equal(core.categoryCode('AMZ'), 'AMZ'); assert.equal(core.categoryCode('아마존'), 'AMZ');
  assert.equal(core.categoryCode('틱톡샵'), 'TT'); assert.equal(core.categoryCode('?'), 'ETC');
  assert.equal(core.ownerOfCategory('쇼피파이'), 'SHP'); assert.equal(core.ownerOfCategory('SD'), 'COMMON');
});

// ───────── 엑셀 ─────────
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22; while (view.getUint32(end, true) !== 0x06054B50) end--;
  const count = view.getUint16(end + 10, true); let p = view.getUint32(end + 16, true);
  const files = {};
  for (let i = 0; i < count; i++) {
    const size = view.getUint32(p + 20, true), nameLength = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true), local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files[name] = new TextDecoder().decode(bytes.slice(start, start + size));
    p += 46 + nameLength + extra + comment;
  }
  return files;
}
const cell = (xml, ref) => new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(xml)?.[0];

test('xlsx helpers: column letters, refs and Excel dates', () => {
  assert.equal(columnLetter(1), 'A'); assert.equal(columnLetter(27), 'AA'); assert.equal(columnIndex('AB'), 28);
  assert.deepEqual(splitRef('L69'), {col: 12, row: 69});
  assert.equal(excelDate(new Date(2026, 11, 10)), 46366);
  assert.throws(() => splitRef('1A'));
});

test('zip is a valid store-only archive with correct CRCs', () => {
  const data = new TextEncoder().encode('hello 견적');
  const zip = zipStore([{name: 'a.txt', data}]);
  assert.equal(String.fromCharCode(...zip.slice(0, 4)), 'PK\x03\x04');
  assert.equal(readZip(zip)['a.txt'], 'hello 견적');
});

test('quote workbook follows the Master template: fixed header block, variable body, totals below', () => {
  let state = pick(withPlatforms('AMZ', 'SHP'), 'AMZ', 'Pro');
  state = core.setMonths(pick(state, 'SHP', 'Master'), 6);
  state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 12);
  const quote = core.buildQuote(catalog, state);
  const files = readZip(buildQuoteXlsx(quote, {date: new Date(2026, 11, 10), customer: '테스트 브랜드'}));
  assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<t xml:space="preserve">견 적 서<\/t>/);
  assert.match(sheet, /225-81-27534/); assert.match(sheet, /Hello@GoodMonday\.me/); assert.match(sheet, /테스트 브랜드/);
  assert.match(cell(sheet, 'C12'), /<v>6<\/v>/);
  assert.match(cell(sheet, 'B14'), /글로벌 마케팅/);
  assert.match(cell(sheet, 'B15'), /번 호/);
  const sheetObject = buildQuoteSheet(quote, {date: new Date(2026, 11, 10)});
  const {supplyRow, vatRow, totalRow} = sheetObject.layout;
  assert.match(cell(sheet, 'C11'), new RegExp(`<f>TEXT\\(L${supplyRow},&quot;#,##0&quot;\\)`));
  assert.match(cell(sheet, `L${supplyRow}`), /<f>SUM\(L\d+(,L\d+)*\)<\/f>/);
  assert.match(cell(sheet, `L${vatRow}`), new RegExp(`<f>ROUND\\(L${supplyRow}\\*J${vatRow},0\\)</f>`));
  assert.match(cell(sheet, `L${totalRow}`), new RegExp(`<f>SUM\\(L${supplyRow}:L${vatRow}\\)</f>`));
  assert.match(cell(sheet, `J${vatRow}`), /<v>0\.1<\/v>/);
  assert.match(sheet, /월 항목의 기간은 견적 상단의 계약 개월수와 연동/);
  // 개월수에 맞춘 줄은 C12 와 연결되고, 직접 바꾼 줄(12)은 숫자로 남음
  assert.match(sheet, /<f>\$C\$12<\/f>/);
  const packRow = quote.lines.findIndex(l => l.itemId === 'P-AMZ-OPS');
  assert.ok(packRow >= 0);
  assert.match(sheet, /<c r="H\d+"[^>]*><v>12<\/v><\/c>/);
  // 고른 줄 수만큼 번호가 붙고, 본문은 15행 이후에서 시작
  const itemRows = [...sheet.matchAll(/<c r="B(\d+)" s="\d+"><v>(\d+)<\/v><\/c>/g)];
  assert.equal(itemRows.length, quote.lines.length);
  assert.ok(itemRows.every(m => Number(m[1]) > 15));
  assert.match(sheet, /자사 웹사이트 \(Shopify\)/);
  // 합친 칸이 겹치지 않고 중복도 없음
  const merges = [...sheet.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map(m => [splitRef(m[1]), splitRef(m[2])]);
  const seen = new Set();
  for (const [a, b] of merges) for (let r = a.row; r <= b.row; r++) for (let c = a.col; c <= b.col; c++) { const key = `${r}:${c}`; assert.ok(!seen.has(key), `겹치는 병합 ${key}`); seen.add(key); }
  assert.match(sheet, /<mergeCells count="(\d+)">/);
  assert.equal(Number(/<mergeCells count="(\d+)"/.exec(sheet)[1]), merges.length);
  assert.match(sheet, /<dataValidation type="list"/);
});

test('the sheet grows with the number of selected services (header rows stay fixed)', () => {
  const small = core.buildQuote(catalog, pick(withPlatforms('AMZ'), 'AMZ', 'Starter'));
  const big = core.buildQuote(catalog, pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', 'Master'), 'META', 'Master'));
  const a = buildQuoteSheet(small).layout, b = buildQuoteSheet(big).layout;
  assert.ok(b.supplyRow > a.supplyRow);
  assert.ok(a.supplyRow > 15);
});

test('an empty quote still produces a valid sheet', () => {
  const quote = core.buildQuote(catalog, pick(withPlatforms('META'), 'META', 'Beginner'));
  const files = readZip(buildQuoteXlsx(quote));
  assert.match(files['xl/worksheets/sheet1.xml'], /<f>0<\/f>/);
});

test('real snapshot: every platform at every tier builds a consistent quote and workbook', () => {
  const snapshot = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
  for (const name of core.TIER_ORDER) {
    const state = core.setMonths(core.setSku(['AMZ', 'META', 'SHP', 'TT'].reduce((s, id) => pick(core.togglePlatform(s, id), id, name), core.newState()), 4), 8);
    const quote = core.buildQuote(snapshot, state);
    const sum = quote.lines.reduce((total, l) => total + (typeof l.amount === 'number' ? l.amount : 0), 0);
    assert.equal(quote.totals.supply, sum, name);
    assert.equal(quote.sections.flatMap(s => s.groups.flatMap(g => g.lines)).length, quote.lines.length, name);
    assert.ok(buildQuoteXlsx(quote).length > 1000, name);
  }
});

// ───────── 서비스 더 담기 · 다음 단계 보기 ─────────
const mixed = () => {
  let s = withPlatforms('AMZ', 'META', 'TT');
  s = pick(s, 'AMZ', 'Pro'); s = pick(s, 'META', 'Starter'); s = pick(s, 'TT', 'Beginner');
  return s;
};

test('어느 단계든 견적에 없는 서비스를 더 담을 수 있다 (Beginner·Starter 는 공통 보관함에)', () => {
  const state = mixed();
  const quote = core.buildQuote(catalog, state);
  const list = core.addableItems(catalog, state, quote);
  const quoted = new Set(quote.lines.map(l => l.itemId));
  assert.ok(list.length > 0 && list.every(a => !quoted.has(a.itemId)), '이미 담긴 서비스는 목록에 없어요');
  const platforms = new Set(list.map(a => a.platform));
  assert.ok(['META', 'TT', 'SHP'].every(p => platforms.has(p)), '선택하지 않은 채널(Shopify)과 낮은 단계 채널(Meta·TikTok)의 서비스도 담을 수 있어요');
  const lowOnly = pick(pick(withPlatforms('META', 'TT'), 'META', 'Starter'), 'TT', 'Beginner');
  const low = core.addableItems(catalog, lowOnly);
  assert.ok(low.length > 0 && low.every(a => a.owner === 'EXTRA'));
  assert.equal(core.buildQuote(catalog, lowOnly).tiers.META, 'Starter');
});

test('고정 단계 채널의 서비스를 담아도 단계는 그대로이고, 담은 줄은 지울 수 있다', () => {
  let state = mixed();
  const meta = core.addableItems(catalog, state).find(a => a.platform === 'META');
  assert.equal(meta.owner, 'EXTRA'); // Meta 는 Starter 라 공통 보관함에 담겨요
  state = core.addLine(state, meta.owner, meta.itemId);
  const quote = core.buildQuote(catalog, state);
  const line = quote.lines.find(l => l.itemId === meta.itemId);
  assert.ok(line && line.locked === false);
  assert.equal(quote.tiers.META, 'Starter');
  assert.ok(!core.addableItems(catalog, state, quote).some(a => a.itemId === meta.itemId));
  state = core.removeLine(state, 'EXTRA', meta.itemId);
  assert.ok(!core.buildQuote(catalog, state).lines.some(l => l.itemId === meta.itemId));
  assert.ok(core.addableItems(catalog, state).some(a => a.itemId === meta.itemId));
});

test('Pro 채널의 서비스는 그 채널 몫으로 담긴다', () => {
  const state = mixed();
  const amz = core.addableItems(catalog, state).find(a => a.platform === 'AMZ');
  assert.equal(amz.owner, 'AMZ');
});

test('검색은 이름·설명·분류로, 채널 필터와 가격순을 함께 쓸 수 있다', () => {
  const list = core.addableItems(catalog, mixed());
  const search = q => core.filterAddable(list, {query: q}).map(a => a.itemId);
  assert.ok(search('성공 수수료').length === 0 || search('성공 수수료').every(id => byId[id].title.includes('성공 수수료')));
  assert.ok(search('shopify').includes('S-SHP-PLAN'), '대소문자 상관없이 찾아요');
  assert.ok(search('시딩').includes('S-SD-COST'), '분류 이름(시딩)으로도 찾아요');
  assert.deepEqual(search('존재하지않는검색어'), []);
  assert.ok(core.filterAddable(list, {platform: 'META'}).every(a => a.platform === 'META'));
  assert.ok(core.filterAddable(list, {platform: 'COMMON'}).every(a => a.platform === 'COMMON'));
  const asc = core.filterAddable(list, {sort: 'priceAsc'}).filter(a => a.price !== null).map(a => a.price);
  assert.deepEqual(asc, [...asc].sort((x, y) => x - y));
  const desc = core.filterAddable(list, {sort: 'priceDesc'}).filter(a => a.price !== null).map(a => a.price);
  assert.deepEqual(desc, [...desc].sort((x, y) => y - x));
  const sorted = core.filterAddable(list, {sort: 'priceAsc'}); // 가격이 없는 항목(실비·성과)은 항상 맨 뒤
  const firstNull = sorted.findIndex(a => a.price === null);
  assert.ok(firstNull === -1 || sorted.slice(firstNull).every(a => a.price === null));
  const counts = core.countByPlatform(list);
  assert.equal(counts.all, list.length);
  assert.equal(counts.META + counts.TT + counts.SHP + counts.AMZ + counts.COMMON, list.length);
});

test('고정 단계는 변경할 수 없고 Pro에서는 Master를 비교하고 적용할 수 있다', () => {
  let state = mixed();
  const meta = core.tierComparison(catalog, state).find(p => p.owner === 'META');
  assert.equal(meta.now, 'Starter');
  assert.ok(meta.options.every(o => !o.canApply));
  assert.equal(core.setUpgrade(state, 'META', 'Pro').tiers.META, 'Starter');
  const amz = core.tierComparison(catalog, state).find(p => p.owner === 'AMZ');
  assert.deepEqual(amz.options.map(o => o.tier), ['Beginner', 'Starter', 'Pro', 'Master']);
  const next = amz.options.find(o => o.tier === 'Master');
  assert.equal(next.canApply, true);
  const changed = core.setUpgrade(state, 'AMZ', 'Master');
  assert.equal(core.buildQuote(catalog, changed).totals.supply, next.supply);
  assert.equal(core.buildQuote(catalog, changed).tiers.AMZ, 'Master');
  assert.equal(core.buildQuote(catalog, core.clearUpgrade(changed, 'AMZ')).tiers.AMZ, 'Pro');
});

test('모두 Master 여도 모든 단계를 볼 수 있지만 적용할 수 있는 단계는 없다', () => {
  const state = pick(withPlatforms('AMZ'), 'AMZ', 'Master');
  const amz = core.tierComparison(catalog, state).find(p => p.owner === 'AMZ');
  assert.equal(amz.options.length, 4);
  assert.ok(amz.options.every(o => !o.canApply));
  assert.equal(amz.options.filter(o => o.isNow).length, 1);
});

test('다음 단계로 바꾸면 삭제한 기본 서비스는 새 단계 구성으로 돌아온다', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
  const first = core.buildQuote(catalog, state).lines.find(l => l.owner === 'AMZ' && !l.locked);
  state = core.removeLine(state, 'AMZ', first.itemId);
  assert.equal(core.tierComparison(catalog, state).find(p => p.owner === 'AMZ').hasEdits, true);
  state = core.setUpgrade(state, 'AMZ', 'Master');
  assert.ok(core.buildQuote(catalog, state).lines.some(l => l.itemId === first.itemId));
});

// ───────── 최소 단위 단위로 늘고 줄기 ─────────
test('최소 단위: "20", "20건", "1,000 개" 모두 읽고, 숫자가 아니면 무시한다', () => {
  assert.deepEqual(core.parseMinimum('20'), {value: 20, label: ''});
  assert.deepEqual(core.parseMinimum('20건'), {value: 20, label: '건'});
  assert.deepEqual(core.parseMinimum(' 20 개 '), {value: 20, label: '개'});
  assert.deepEqual(core.parseMinimum('１，０００개'), {value: 1000, label: '개'}); // 전각 숫자·쉼표
  for (const bad of ['', '건', '0', '-5', '1.5', 'a20', null, undefined]) assert.equal(core.parseMinimum(bad), null, String(bad));
});

test('최소 단위가 있는 단위당 항목은 20 → 40 → 60 으로 움직이고, 아래로는 최소 단위 밑으로 못 내려간다', () => {
  const seed = {...byId['S-SD-EDIT'], minimum: '20건'};
  const rule = core.quantityRule(seed, {sku: 3, months: 6});
  assert.deepEqual([rule.min, rule.step, rule.unit, rule.defaultQty], [20, 20, '건', 20]);
  assert.deepEqual([40, 60, 80].map(n => core.snapQuantity(rule, n)), [40, 60, 80]);
  assert.equal(core.snapQuantity(rule, 50), 60); // 중간 값은 가까운 단위로
  assert.equal(core.snapQuantity(rule, 5), 20);
  assert.equal(core.snapQuantity(rule, 0), 20);
  const once = core.quantityRule({...byId['S-AMZ-ADD'], minimum: '3회'}, {sku: 3, months: 6});
  assert.deepEqual([once.step, once.unit], [3, '회']);
  const onetime = core.quantityRule({...byId['S-SHP-PLAN'], minimum: '2'}, {sku: 3, months: 6});
  assert.deepEqual([onetime.min, onetime.step, onetime.unit], [2, 2, '회']);
  assert.equal(core.quantityRule({...byId['S-AMZ-ADD'], minimum: ''}, {sku: 3, months: 6}).step, 1, '최소 단위가 없으면 1씩');
});

// ───────── 수량 할인 + 견적 세부내용 ─────────
const withRules = (...rules) => ({...catalog, volumeRules: rules.map(([code, from, rate, note = '']) => ({code, from, rate, note}))});
const proState = () => pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
const lineOf = (quote, id) => quote.lines.find(l => l.itemId === id);

test('수량 할인: 닿은 가장 높은 구간 하나만, 줄 전체 수량에 적용된다', () => {
  const rules = withRules(['S-SD-EDIT', 40, 5, '40건 이상'], ['S-SD-EDIT', 100, 10]);
  let state = core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 20);
  let line = lineOf(core.buildQuote(rules, state), 'S-SD-EDIT');
  assert.equal(line.qty, 20); assert.equal(line.volumeRate, 0); assert.equal(line.unitPrice, 200000);
  assert.deepEqual([line.volumeNext.from, line.volumeNext.rate], [40, 5]); // 다음 구간 안내
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 40);
  line = lineOf(core.buildQuote(rules, state), 'S-SD-EDIT');
  assert.equal(line.volumeRate, 5); assert.equal(line.unitPrice, 190000); assert.equal(line.amount, 40 * 190000);
  assert.equal(line.volumeAmount, -40 * 10000); assert.equal(line.volumeNote, '40건 이상');
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 100);
  line = lineOf(core.buildQuote(rules, state), 'S-SD-EDIT');
  assert.equal(line.volumeRate, 10); assert.equal(line.unitPrice, 180000); assert.equal(line.amount, 100 * 180000); // 5% 와 10% 를 겹쳐 빼지 않아요
  assert.equal(line.volumeNext, null, '마지막 구간 뒤엔 안내할 다음 구간이 없어요');
  assert.equal(lineOf(core.buildQuote(catalog, state), 'S-SD-EDIT').volumeRate, 0, '규칙이 없으면 할인도 없어요');
});

test('TIER 칸의 숫자는 티어가 제안하는 개수: 2 이상이면 그 개수가 기본 수량이 되고, 개월·SKU 항목은 따르지 않는다', () => {
  const counts = {'S-SD-EDIT': [60, 40, 20, 0, 0], 'S-SD-COST': [3, 0, 0, 0, 0], 'P-AMZ-OPS': [3, 1, 1, 0, 0], 'S-AMZ-THUMB': [4, 0, 1, 1, 0]};
  const cat = {...catalog, assignments: catalog.assignments.map(a => (counts[a.itemId] ? {...a, quantities: counts[a.itemId]} : a))};
  const master = Object.fromEntries(core.buildQuote(cat, pick(withPlatforms('AMZ'), 'AMZ', 'Master')).lines.map(l => [l.itemId, l]));
  assert.equal(master['S-SD-EDIT'].qty, 60, '단위당: 최소 단위 20 칸에 맞는 60 그대로');
  assert.equal(master['S-SD-EDIT'].defaultQty, 60); assert.equal(master['S-SD-EDIT'].overridden, false);
  assert.equal(master['S-SD-COST'].qty, 3, '실비 항목도 개수 그대로');
  assert.equal(master['P-AMZ-OPS'].qty, 6, '월 정액은 개수가 아니라 계약 개월수');
  assert.equal(master['S-AMZ-THUMB'].qty, 3, 'SKU 연동은 개수가 아니라 SKU 개수 (기본 SKU 3)');
  // Pro: 40, Starter: 20 (고정 티어는 그 개수로 잠겨요)
  const pro = lineOf(core.buildQuote(cat, proState()), 'S-SD-EDIT');
  assert.equal(pro.qty, 40); assert.equal(pro.locked, false);
  const starter = lineOf(core.buildQuote(cat, pick(withPlatforms('AMZ'), 'AMZ', 'Starter')), 'S-SD-EDIT');
  assert.equal(starter.qty, 20); assert.equal(starter.locked, false, '시딩은 고정 단계에서도 수량을 바꿀 수 있어요'); assert.equal(starter.fixed, true);
  // 1 = 기본 수량(최소 단위), 최소 단위 사이 값은 가까운 칸으로, 최소 단위보다 작으면 최소 단위로
  const one = lineOf(core.buildQuote(catalog, proState()), 'S-SD-EDIT');
  assert.equal(one.qty, 20, '기존처럼 1 = 기본 수량');
  const odd = {...catalog, assignments: catalog.assignments.map(a => (a.itemId === 'S-SD-EDIT' ? {...a, quantities: [1, 30, 1, 0, 0]} : a))};
  assert.equal(lineOf(core.buildQuote(odd, proState()), 'S-SD-EDIT').qty, 40, '30은 20칸에 맞춰 40');
  // 직접 바꾼 수량은 개수 기본값 위에서 '기본 수량으로' 되돌릴 수 있어요
  const edited = core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 80);
  const back = lineOf(core.buildQuote(cat, edited), 'S-SD-EDIT');
  assert.deepEqual([back.qty, back.defaultQty, back.overridden], [80, 40, true]);
  assert.equal(lineOf(core.buildQuote(cat, core.resetQuantity(edited, 'COMMON', 'S-SD-EDIT')), 'S-SD-EDIT').qty, 40);
});

test('계약 기간은 6개월 단위로만 움직이고, 월 정액 줄의 개월수도 같은 단위다', () => {
  assert.deepEqual([5, 6, 7, 8, 9, 10, 17, 18, 40, 'x', ''].map(v => core.setMonths(core.newState(), v).months), [6, 6, 6, 6, 12, 12, 18, 18, 36, 6, 6]);
  assert.deepEqual([core.LIMITS.months.min, core.LIMITS.months.max, core.LIMITS.months.step], [6, 36, 6]);
  let state = core.setMonths(proState(), 12);
  const pkgLine = () => lineOf(core.buildQuote(catalog, state), 'P-AMZ-OPS');
  assert.deepEqual([pkgLine().qty, pkgLine().min, pkgLine().step, pkgLine().unit], [12, 6, 6, '개월']);
  for (const [typed, snapped] of [[7, 6], [9, 12], [2, 6], [30, 30], [31, 30], [14, 12]]) {
    state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', typed);
    assert.equal(pkgLine().qty, snapped, `${typed}개월 → ${snapped}개월`);
  }
  // 개월 기준 할인 구간도 6의 배수로 안내해요 (10개월 이상 → 12개월)
  const rules = withRules(['P-AMZ-OPS', 10, 10]);
  assert.deepEqual(lineOf(core.buildQuote(rules, proState()), 'P-AMZ-OPS').volumeNudge.target, 12);
});

test('가장 높은 수량 할인 구간에 닿으면 volumeTop 이 켜지고 견적 확인용 정가 소계가 따로 계산된다', () => {
  const rules = withRules(['S-SD-EDIT', 40, 5], ['S-SD-EDIT', 100, 10]);
  const at = qty => lineOf(core.buildQuote(rules, core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', qty)), 'S-SD-EDIT');
  assert.deepEqual([20, 40, 80, 100, 120].map(q => at(q).volumeTop), [false, false, false, true, true], '5%만 받는 40·80은 아직 최고가 아니에요');
  assert.equal(lineOf(core.buildQuote(catalog, proState()), 'S-SD-EDIT').volumeTop, false, '규칙이 없으면 없어요');
  // 구간이 하나뿐이면 그 구간이 곧 최고 할인
  assert.equal(lineOf(core.buildQuote(withRules(['S-SD-EDIT', 40, 5]), core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 40)), 'S-SD-EDIT').volumeTop, true);
  // 정가 소계 = 줄별 정가 금액의 합, 적용 소계 = 줄별 금액의 합
  const quote = core.buildQuote(rules, core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 100));
  const groups = quote.sections.flatMap(sec => sec.groups);
  for (const g of groups) {
    assert.equal(g.listSubtotal, g.lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.listAmount : 0), 0));
    assert.equal(g.subtotal, g.lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0));
  }
  assert.ok(groups.some(g => g.listSubtotal > g.subtotal), '할인이 들어간 묶음은 정가 소계가 더 커요');
  assert.equal(groups.reduce((sum, g) => sum + g.listSubtotal, 0), quote.listTotals.supply, '정가 소계의 합 = 요약 박스 정가');
});

test('다음 할인 구간 안내: 몇 개 더 담으면 얼마가 할인되는지 계산한다 (서비스·패키지 모두)', () => {
  const rules = withRules(['S-SD-EDIT', 40, 5], ['S-SD-EDIT', 100, 10]);
  let state = core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 20);
  let line = lineOf(core.buildQuote(rules, state), 'S-SD-EDIT');
  assert.deepEqual(line.volumeNudge, {add: 20, target: 40, rate: 5, saving: (200000 - 190000) * 40}, '20개 더 담으면 5%, 40개 × 1만원 = 40만원');
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 40);
  line = lineOf(core.buildQuote(rules, state), 'S-SD-EDIT');
  assert.deepEqual(line.volumeNudge, {add: 60, target: 100, rate: 10, saving: (200000 - 180000) * 100}, '이미 5%여도 다음 구간(10%)을 안내해요');
  assert.equal(lineOf(core.buildQuote(rules, core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 100)), 'S-SD-EDIT').volumeNudge, null, '마지막 구간이면 안내가 없어요');

  // 구간 시작 수량이 한 칸(최소 단위) 사이에 걸리면 닿을 수 있는 다음 칸으로 안내해요
  const odd = lineOf(core.buildQuote(withRules(['S-SD-EDIT', 50, 5]), core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 20)), 'S-SD-EDIT');
  assert.deepEqual([odd.volumeNudge.target, odd.volumeNudge.add], [60, 40]);

  // 패키지(월 항목)도 똑같이: 6개월 → 12개월
  const pkg = lineOf(core.buildQuote(withRules(['P-AMZ-OPS', 12, 10]), proState()), 'P-AMZ-OPS');
  assert.equal(pkg.type, 'PACKAGE'); assert.equal(pkg.volumeRate, 0);
  assert.deepEqual(pkg.volumeNudge, {add: 6, target: 12, rate: 10, saving: (pkg.unitPrice - Math.round(pkg.unitPrice * 0.9)) * 12});
  assert.ok(pkg.volumeNudge.saving > 0);

  // 늘릴 수 없는 고정 줄·금액이 정해지지 않은 줄에는 안내하지 않아요 (다음 구간 정보는 그대로 있어요)
  const fixed = pick(withPlatforms('AMZ'), 'AMZ', 'Starter');
  const locked = lineOf(core.buildQuote(withRules(['P-AMZ-OPS', 12, 10]), fixed), 'P-AMZ-OPS');
  assert.ok(locked.locked && locked.volumeNext); assert.equal(locked.volumeNudge, null);
  assert.equal(lineOf(core.buildQuote(withRules(['S-AMZ-FEE', 12, 10]), proState()), 'S-AMZ-FEE').volumeNudge, null);
  assert.equal(core.volumeNudge({min: 20, step: 20}, 200000, 20, {from: 40000, rate: 5}), null, '9,999 위로는 담을 수 없어요');
  assert.equal(core.volumeNudge({min: 1, step: 1}, 1, 1, {from: 2, rate: 5}), null, '깎이는 금액이 0원이면 안내하지 않아요');
});

test('패키지 줄에는 들어 있는 서비스(이름·수량)가 붙고, 정가 합계는 적용 합계와 따로 계산된다', () => {
  const quote = core.buildQuote(catalog, proState());
  const line = lineOf(quote, 'P-AMZ-OPS'), thumb = catalog.services.find(s => s.id === 'S-AMZ-THUMB');
  assert.deepEqual(line.includes, [{title: thumb.title, quantity: 2}], '시트 PACKAGE 탭의 구성 서비스 이름 × 수량');
  assert.ok(quote.lines.filter(l => l.type !== 'PACKAGE').every(l => Array.isArray(l.includes) && l.includes.length === 0), '단일 서비스에는 목록이 없어요');
  const list = quote.lines.reduce((sum, l) => sum + (l.listAmount || 0), 0);
  assert.equal(quote.listTotals.supply, list);
  assert.equal(quote.listTotals.vat, Math.round(list * 0.1));
  assert.equal(quote.listTotals.total, list + quote.listTotals.vat);
  assert.ok(quote.discount.total < 0 && quote.listTotals.supply > quote.totals.supply, '혜택이 있으면 정가가 더 커요');
  assert.equal(quote.listTotals.supply + quote.discount.total, quote.totals.supply, '정가 + 할인 = 적용 공급가액');
  const flat = {...catalog, assignments: catalog.assignments.map(a => ({...a, benefitApplied: false, discount: 0, netPrice: a.price}))};
  const plain = core.buildQuote(flat, proState());
  assert.equal(plain.discount.total, 0); assert.deepEqual(plain.listTotals, {supply: plain.totals.supply, vat: plain.totals.vat, total: plain.totals.total}, '할인이 없으면 정가 = 적용 금액');
});

test('상세 견적에서 다음 할인 수량을 적용하면 최소 단위를 맞추고 다른 선택과 엑셀 금액을 유지한다', () => {
  const rules = withRules(['S-SD-EDIT', 50, 5], ['S-SD-EDIT', 100, 10]);
  let state = core.setQuantity(proState(), 'AMZ', 'P-AMZ-OPS', 18);
  state = core.addLine(state, 'EXTRA', 'S-SHP-PLAN');
  const before = core.buildQuote(rules, state);
  const initial = lineOf(before, 'S-SD-EDIT');
  assert.equal(initial.volumeNudge.target, 60, '50개 할인 구간에 닿으려면 20개 단위로 60개를 담음');
  state = core.setQuantity(state, initial.owner, initial.itemId, initial.volumeNudge.target);
  const first = lineOf(core.buildQuote(rules, state), initial.itemId);
  assert.deepEqual([first.qty, first.volumeRate, first.unitPrice], [60, 5, 190000]);
  state = core.setQuantity(state, first.owner, first.itemId, first.volumeNudge.target);
  const quote = core.buildQuote(rules, state), line = lineOf(quote, initial.itemId);
  assert.deepEqual([line.qty, line.volumeRate, line.unitPrice, line.amount], [100, 10, 180000, 18000000]);
  assert.equal(line.volumeNudge, null, '최대 할인에 도달하면 추가 적용 대상이 없음');
  for (const previous of before.lines.filter(l => l.itemId !== initial.itemId)) {
    const current = lineOf(quote, previous.itemId);
    assert.deepEqual([current.qty, current.amount], [previous.qty, previous.amount], previous.title);
  }
  assert.equal(quote.totals.supply, before.totals.supply - initial.amount + line.amount);
  const workbook = buildQuoteSheet(quote);
  const row = [...workbook.cells.values()].find(c => c.col === 4 && c.value === line.title).row;
  const xml = readZip(workbook.toBytes())['xl/worksheets/sheet1.xml'];
  assert.match(cell(xml, `H${row}`), /<v>100<\/v>/);
  assert.match(cell(xml, `J${row}`), /<v>180000<\/v>/);
  assert.match(cell(xml, `L${row}`), /<v>18000000<\/v>/);
  assert.match(cell(xml, `L${workbook.layout.supplyRow}`), new RegExp(`<v>${quote.totals.supply}<\\/v>`));
});

test('상세 견적의 기간 할인 적용은 선택한 서비스만 늘리고 엑셀에도 개별 기간으로 반영한다', () => {
  const rules = withRules(['P-AMZ-OPS', 10, 10]);
  let state = proState();
  const before = core.buildQuote(rules, state), initial = lineOf(before, 'P-AMZ-OPS');
  state = core.setQuantity(state, initial.owner, initial.itemId, initial.volumeNudge.target);
  const quote = core.buildQuote(rules, state), line = lineOf(quote, initial.itemId);
  assert.deepEqual([state.months, quote.months, line.qty, line.volumeRate], [6, 6, 12, 10]);
  assert.equal(lineOf(quote, 'S-ST').qty, 6, '다른 월 서비스는 기존 계약 기간을 따름');
  assert.equal(lineOf(quote, 'S-AMZ-FEE').qty, 6, '별도 정산 항목도 임의로 늘리지 않음');
  const workbook = buildQuoteSheet(quote);
  const row = [...workbook.cells.values()].find(c => c.col === 4 && c.value === line.title).row;
  const xml = readZip(workbook.toBytes())['xl/worksheets/sheet1.xml'];
  assert.match(cell(xml, 'C12'), /<v>6<\/v>/);
  assert.match(cell(xml, `H${row}`), /<v>12<\/v>/);
  assert.doesNotMatch(cell(xml, `H${row}`), /<f>/, '개별 적용한 기간은 전체 계약 기간으로 되돌아가지 않음');
  assert.match(cell(xml, `J${row}`), /<v>7200000<\/v>/);
  assert.match(cell(xml, `L${row}`), /<v>86400000<\/v>/);
});

test('혜택으로 이미 0원인 항목에는 수량 할인 배지·다음 구간 안내를 붙이지 않는다', () => {
  const free = {...withRules(['S-SD-EDIT', 40, 5], ['S-SD-EDIT', 100, 10]),
    assignments: catalog.assignments.map(a => (a.itemId === 'S-SD-EDIT' ? {...a, benefitApplied: true, discount: -a.price, netPrice: 0} : a))};
  for (const qty of [20, 40, 100]) {
    const line = lineOf(core.buildQuote(free, core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', qty)), 'S-SD-EDIT');
    assert.equal(line.unitPrice, 0, '혜택으로 0원'); assert.equal(line.amount, 0);
    assert.equal(line.volumeRate, 0, `${qty}개여도 깎을 금액이 없어요`); assert.equal(line.volumeNext, null); assert.equal(line.volumeAmount, 0);
  }
  const paid = lineOf(core.buildQuote(withRules(['S-SD-EDIT', 40, 5]), core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 40)), 'S-SD-EDIT');
  assert.equal(paid.volumeRate, 5, '돈이 남아 있는 항목은 그대로 할인돼요');
  const half = {...withRules(['S-SD-EDIT', 40, 5]), assignments: catalog.assignments.map(a => (a.itemId === 'S-SD-EDIT' ? {...a, benefitApplied: true, discount: -100000, netPrice: a.price - 100000} : a))};
  assert.equal(lineOf(core.buildQuote(half, core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 40)), 'S-SD-EDIT').unitPrice, 95000, '혜택 후 10만원의 5%');
});

test('월 항목은 계약 개월수로 수량 할인이 정해지고, 별도 정산 항목에는 붙지 않는다', () => {
  const rules = withRules(['S-ST', 12, 10], ['S-AMZ-FEE', 2, 10]);
  let quote = core.buildQuote(rules, core.setMonths(proState(), 6));
  assert.equal(lineOf(quote, 'S-ST').volumeRate, 0);
  quote = core.buildQuote(rules, core.setMonths(proState(), 12));
  assert.equal(lineOf(quote, 'S-ST').volumeRate, 10);
  assert.equal(lineOf(quote, 'S-ST').amount, 12 * 900000);
  assert.equal(lineOf(quote, 'S-AMZ-FEE').volumeRate, 0); // 금액이 정해지지 않은 항목
  assert.equal(typeof lineOf(quote, 'S-AMZ-FEE').amount, 'string');
});

test('견적 세부내용: 정가 → 혜택 할인 → 수량 할인 → 적용 금액이 항목마다, 합계마다 맞아떨어진다', () => {
  const benefit = {...services.find(s => s.id === 'S-META-OPS'), benefitApplied: true, discount: -500000, netPrice: 1500000};
  const cat = {...withRules(['S-SD-EDIT', 40, 5], ['S-META-OPS', 6, 10]), services: services.map(s => (s.id === 'S-META-OPS' ? benefit : s)),
    assignments: catalog.assignments.map(a => (a.itemId === 'S-META-OPS' ? {...a, discount: -500000, netPrice: 1500000, benefitApplied: true} : a))};
  let state = pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', 'Pro'), 'META', 'Pro');
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 40);
  const quote = core.buildQuote(cat, state);
  const meta = lineOf(quote, 'S-META-OPS'), edit = lineOf(quote, 'S-SD-EDIT');
  // META: 월 2,000,000 정가, 혜택 −500,000 → 1,500,000, 6개월이면 수량 할인 10% → 1,350,000
  assert.equal(meta.qty, 6); assert.equal(meta.listAmount, 6 * 2000000);
  assert.equal(meta.benefitAmount, -6 * 500000); assert.equal(meta.volumeAmount, -6 * 150000);
  assert.equal(meta.amount, 6 * 1350000);
  assert.equal(edit.listAmount, 40 * 200000); assert.equal(edit.benefitAmount, 0); assert.equal(edit.volumeAmount, -40 * 10000);
  for (const l of quote.lines.filter(l => typeof l.amount === 'number')) assert.equal(l.listAmount + l.benefitAmount + l.volumeAmount, l.amount, l.title);
  const d = quote.discount;
  assert.equal(d.list + d.total, quote.totals.supply, '정가 합계 + 할인 합계 = 공급가액');
  assert.equal(d.benefit, quote.lines.reduce((s, l) => s + l.benefitAmount, 0));
  assert.equal(d.total, d.benefit + d.volume); assert.ok(d.total < 0);
  assert.deepEqual(d.lines.map(l => l.itemId).sort(), ['P-AMZ-OPS', 'S-META-OPS', 'S-SD-EDIT']); // P-AMZ-OPS 는 원래 패키지 혜택이 들어 있는 항목
  assert.ok(core.buildQuote(catalog, proState()).discount.lines.every(l => l.volumeAmount === 0), '규칙이 없으면 수량 할인은 없어요');
});

test('엑셀: 수량 할인이 들어간 단가로 나가서 “수량 × 단가 = 금액”이 그대로 맞고, 할인 문구는 넣지 않는다', () => {
  const state = core.setQuantity(proState(), 'COMMON', 'S-SD-EDIT', 40);
  const quote = core.buildQuote(withRules(['S-SD-EDIT', 40, 5, '대량 할인 메모']), state);
  const row = quote.lines.findIndex(l => l.itemId === 'S-SD-EDIT');
  assert.equal(quote.lines[row].unitPrice, 190000);
  const sheet = readZip(buildQuoteXlsx(quote, {date: new Date(2026, 11, 10)}))['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<c r="J\d+"[^>]*><v>190000<\/v><\/c>/, '할인이 들어간 단가');
  assert.doesNotMatch(sheet, /<c r="J\d+"[^>]*><v>200000<\/v><\/c>/, '정가 단가는 단가칸에 나가지 않아요');
  assert.doesNotMatch(sheet, /대량 할인 메모|수량 할인|혜택/, '견적서에는 할인 설명을 넣지 않아요');
});

test('다음 단계는 수동 추가 및 수량을 유지하고 새 기본 구성과 겹치면 한 번만 담는다', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', 'Pro');
  state = core.addLine(state, 'AMZ', 'S-AMZ-THUMB');
  state = core.setQuantity(state, 'AMZ', 'S-AMZ-THUMB', 4);
  state = core.addLine(state, 'EXTRA', 'S-TT-SNS');
  state = core.setQuantity(state, 'EXTRA', 'S-TT-SNS', 60);
  state = core.addLine(state, 'AMZ', 'S-AMZ-ADD');
  state = core.setQuantity(state, 'AMZ', 'S-AMZ-ADD', 3);
  const before = core.buildQuote(catalog, state);
  const next = core.tierComparison(catalog, state, before)[0].options.find(o => o.tier === 'Master');
  state = core.setUpgrade(state, 'AMZ', 'Master');
  let quote = core.buildQuote(catalog, state);
  assert.equal(quote.totals.supply, next.supply);
  assert.equal(quote.lines.filter(l => l.itemId === 'S-AMZ-THUMB').length, 1);
  assert.equal(quote.lines.find(l => l.itemId === 'S-AMZ-THUMB').qty, 4);
  assert.equal(quote.lines.find(l => l.itemId === 'S-AMZ-ADD').qty, 3);
  assert.equal(quote.lines.find(l => l.itemId === 'S-TT-SNS').qty, 60);
  state = core.setQuantity(state, 'AMZ', 'S-AMZ-THUMB', 5);
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'S-AMZ-THUMB').qty, 5);
  state = core.clearUpgrade(state, 'AMZ');
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'S-AMZ-THUMB').qty, 5);
  state = core.setUpgrade(state, 'AMZ', 'Master');
  state = core.removeLine(state, 'AMZ', 'S-AMZ-THUMB');
  assert.ok(!core.buildQuote(catalog, state).lines.some(l => l.itemId === 'S-AMZ-THUMB'));
});

test('기본 서비스에 직접 지정한 수량은 단계 비교·변경·복귀와 견적서에서 유지한다', () => {
  let state = pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', 'Pro'), 'META', 'Pro');
  state = core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 100);
  state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 18);
  state = core.setQuantity(state, 'META', 'S-META-OPS', 12);
  const before = core.buildQuote(catalog, state);
  const next = core.tierComparison(catalog, state, before).find(p => p.owner === 'AMZ').options.find(o => o.tier === 'Master');
  const upgraded = core.setUpgrade(state, 'AMZ', 'Master');
  const quote = core.buildQuote(catalog, upgraded);
  assert.equal(quote.totals.supply, next.supply, '비교 금액은 실제 적용 금액과 같음');
  assert.equal(lineOf(quote, 'S-SD-EDIT').qty, 100, '시딩 기본값 20으로 줄어들지 않음');
  assert.equal(lineOf(quote, 'S-SD-EDIT').amount, 100 * 200000);
  assert.equal(lineOf(quote, 'P-AMZ-OPS').qty, 18, '바꾼 채널의 기본 서비스도 유지');
  assert.equal(lineOf(quote, 'S-META-OPS').qty, 12, '다른 채널도 유지');
  assert.ok(lineOf(quote, 'S-SD-COST'), 'Master 기본 서비스는 새로 추가');
  const sheet = readZip(buildQuoteXlsx(quote))['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<c r="H\d+"[^>]*><v>100<\/v><\/c>/, '견적서 수량도 100');
  const back = core.clearUpgrade(upgraded, 'AMZ');
  const roundTrip = core.setUpgrade(back, 'AMZ', 'Master');
  for (const s of [back, roundTrip]) {
    const q = core.buildQuote(catalog, s);
    assert.equal(lineOf(q, 'S-SD-EDIT').qty, 100);
    assert.equal(lineOf(q, 'P-AMZ-OPS').qty, 18);
  }
  assert.equal(lineOf(before, 'S-SD-EDIT').qty, 100, '원래 견적은 바뀌지 않음');
});

test('직접 정하지 않은 수량은 새 단계 기본값을 따르고 수량 초기화도 새 기본값을 쓴다', () => {
  const cat = {...catalog, assignments: catalog.assignments.map(a => a.itemId === 'S-SD-EDIT' ? {...a, quantities: [60, 20, 20, 0, 0]} : a)};
  const state = proState();
  assert.equal(lineOf(core.buildQuote(cat, state), 'S-SD-EDIT').qty, 20);
  const upgraded = core.setUpgrade(state, 'AMZ', 'Master');
  assert.equal(lineOf(core.buildQuote(cat, upgraded), 'S-SD-EDIT').qty, 60);
  const edited = core.setUpgrade(core.setQuantity(state, 'COMMON', 'S-SD-EDIT', 100), 'AMZ', 'Master');
  assert.equal(lineOf(core.buildQuote(cat, edited), 'S-SD-EDIT').qty, 100);
  const reset = core.resetQuantity(edited, 'COMMON', 'S-SD-EDIT');
  assert.equal(lineOf(core.buildQuote(cat, reset), 'S-SD-EDIT').qty, 60);
});

test('Amazon 은 Beginner·Starter 를 카드에서 바로 고른다', () => {
  const state = core.togglePlatform(core.newState(), 'AMZ');
  for (const tier of ['Beginner', 'Starter']) {
    const picked = core.pickTier(state, 'AMZ', tier);
    assert.equal(core.allDecided(picked), true);
    assert.equal(core.buildQuote(catalog, picked).tiers.AMZ, tier);
  }
});
test('고정 단계(Starter)에서도 시딩 수량은 바꿀 수 있고, 다른 항목 수량·빼기는 막혀 있다', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', 'Starter');
  const seed = core.buildQuote(catalog, state).lines.find(l => l.category === 'SD' && l.step > 1);
  assert.ok(seed, '시딩 줄이 있어야 해요');
  state = core.setQuantity(state, seed.owner, seed.itemId, seed.qty + seed.step * 2);
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === seed.itemId).qty, seed.qty + seed.step * 2);
  const other = core.buildQuote(catalog, state).lines.find(l => l.category !== 'SD' && l.billing === 'PER_UNIT');
  if (other) {
    const before = other.qty;
    state = core.setQuantity(state, other.owner, other.itemId, before + 5);
    assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === other.itemId).qty, before, '시딩이 아닌 항목은 그대로');
  }
});

test('PSD 원본 제공도 SKU 개수를 따른다', async () => {
  const {isSkuLinked} = await import('../assets/catalog.js');
  assert.equal(isSkuLinked({billing: 'PER_UNIT', title: 'Amazon PSD 원본 제공', description: ''}), true);
  assert.equal(isSkuLinked({billing: 'PER_UNIT', title: '무가 시딩', description: ''}), false);
});


test('단계 구성 없이도 서비스를 바로 담을 수 있다 (공통 항목은 따라오지 않음)', () => {
  let state = core.newState();
  assert.deepEqual(core.buildQuote(catalog, state).lines, [], '처음에는 비어 있음');
  const add = core.addableItems(catalog, state).find(a => a.itemId === 'S-SHP-PLAN');
  assert.equal(add.owner, 'EXTRA');
  state = core.addLine(state, add.owner, add.itemId);
  const quote = core.buildQuote(catalog, state);
  assert.deepEqual(quote.lines.map(l => l.itemId), ['S-SHP-PLAN']);
  assert.deepEqual(quote.tiers, {}, '단계가 없어요');
  assert.ok(!quote.lines[0].fixed, '직접 담은 줄은 바꾸고 뺄 수 있어요');
  // 단계를 고른 채널과 섞이면: 그 채널 구성 + 공통 항목은 그 채널 단계를 따르고, 패키지는 그대로
  let mixed = core.pickTier(core.togglePlatform(state, 'AMZ'), 'AMZ', 'Beginner');
  const m = core.buildQuote(catalog, mixed);
  assert.equal(m.tiers.AMZ, 'Beginner');
  assert.ok(m.lines.some(l => l.itemId === 'S-AMZ-THUMB'));
  assert.ok(m.lines.some(l => l.itemId === 'S-SHP-PLAN' && l.owner === 'EXTRA'));
  assert.equal(m.tiers.SHP, undefined);
});
test('단계 구성은 한 번에 하나: 바꾸면 갈아 끼우고, 빼도 따로 담은 서비스는 남는다', () => {
  let state = core.addLine(core.newState(), 'EXTRA', 'S-SHP-PLAN');
  assert.equal(core.planOf(state), null);
  state = core.applyPlan(state, 'Beginner');
  assert.equal(core.planOf(state), 'Beginner');
  assert.deepEqual(state.platforms, ['AMZ']);
  state = core.applyPlan(state, 'Master');
  assert.equal(core.planOf(state), 'Master');
  assert.deepEqual(state.platforms, ['AMZ', 'META', 'SHP', 'TT']);
  assert.equal(core.buildQuote(catalog, state).lines.filter(l => l.itemId === 'S-SHP-PLAN').length, 1, '겹치면 한 줄만');
  state = core.applyPlan(state, 'Pro');
  assert.deepEqual(state.platforms, ['AMZ', 'META', 'SHP'], '이전 구성의 채널은 남지 않음');
  state = core.applyPlan(state, null);
  assert.equal(core.planOf(state), null);
  assert.deepEqual(core.buildQuote(catalog, state).lines.map(l => l.itemId), ['S-SHP-PLAN']);
  assert.deepEqual(core.buildQuote(catalog, core.removeLine(state, 'EXTRA', 'S-SHP-PLAN')).lines, []);
});
test('네 채널을 모두 고르면 Pro·Master 를 제안 견적안으로 바로 고를 수 있다', () => {
  let state = withPlatforms('AMZ', 'SHP', 'META', 'TT');
  for (const tier of ['Pro', 'Master']) {
    let picked = state; for (const id of state.platforms) picked = core.pickTier(picked, id, tier);
    assert.equal(core.allDecided(picked), true);
    for (const id of state.platforms) assert.equal(core.buildQuote(catalog, picked).tiers[id], tier);
  }
});
