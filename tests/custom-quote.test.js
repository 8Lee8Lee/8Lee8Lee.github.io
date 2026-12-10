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
const pick = (state, platform, answers) => Object.entries(answers).reduce((s, [q, v]) => core.setAnswer(s, platform, q, v), state);
const withPlatforms = (...ids) => ids.reduce((s, id) => core.togglePlatform(s, id), core.newState());
const PATHS = {
  Beginner1: {q1: false}, Beginner2: {q1: true, q2: false, q3: false}, Starter1: {q1: true, q2: false, q3: true},
  Starter2: {q1: true, q2: true, q4: false}, Pro: {q1: true, q2: true, q4: true, q5: false}, Master: {q1: true, q2: true, q4: true, q5: true},
};

test('the fixture catalog is valid', () => { assert.equal(validateCatalog(catalog), catalog); });

test('tier diagnosis follows the agreed question paths', () => {
  const tiers = Object.fromEntries(Object.entries(PATHS).map(([name, answers]) => [name, core.walk('TT', answers, ['TT']).tier]));
  assert.deepEqual(tiers, {Beginner1: 'Beginner', Beginner2: 'Beginner', Starter1: 'Starter', Starter2: 'Starter', Pro: 'Pro', Master: 'Master'});
});

test('unanswered questions are asked one at a time and never offer a "모르겠어요" path', () => {
  assert.deepEqual(core.walk('AMZ', {}, ['AMZ']), {asked: ['q1'], next: 'q1', tier: null});
  assert.equal(core.walk('AMZ', {q1: true}, ['AMZ']).next, 'q2');
  assert.equal(core.walk('AMZ', {q1: true, q2: true}, ['AMZ']).next, 'q4');
  assert.equal(core.walk('AMZ', {q1: true, q2: true, q4: true, q5: true}, ['AMZ']).next, null);
  assert.equal(core.walk('AMZ', {q1: 'maybe'}, ['AMZ']).next, 'q1'); // 불리언이 아니면 답이 아님
  assert.ok(core.PLATFORMS.every(p => ['q1', 'q2', 'q3', 'q4', 'q5'].every(q => core.question(p.id, q).text)));
});

test('Q3-1 (landing page) is asked only for Amazon when Meta is also selected', () => {
  const answers = {q1: true, q2: false, q3: true};
  assert.equal(core.walk('AMZ', answers, ['AMZ']).tier, 'Starter');
  assert.equal(core.walk('AMZ', answers, ['AMZ', 'META']).next, 'q31');
  assert.equal(core.walk('AMZ', {...answers, q31: false}, ['AMZ', 'META']).tier, 'Starter');
  assert.equal(core.walk('META', answers, ['AMZ', 'META']).tier, 'Starter');
  let state = pick(withPlatforms('AMZ', 'META'), 'AMZ', {...answers, q31: false});
  assert.equal(state.answers.AMZ.q31, false);
  state = core.togglePlatform(state, 'META'); // Meta 를 빼면 q31 은 길에서 사라지고 답도 지워집니다
  assert.equal(state.answers.AMZ.q31, undefined);
  assert.equal(core.diagnosis(state).AMZ.tier, 'Starter');
});

test('changing an earlier answer clears the dependent later answers and re-diagnoses', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Master);
  assert.equal(core.diagnosis(state).AMZ.tier, 'Master');
  state = core.setAnswer(state, 'AMZ', 'q2', false); // 판매 중 → 판매 안 함: q4·q5 답은 사라지고 q3 부터 다시
  assert.deepEqual(state.answers.AMZ, {q1: true, q2: false});
  assert.equal(core.diagnosis(state).AMZ.next, 'q3');
  assert.equal(core.diagnosis(state).AMZ.tier, null);
  state = core.setAnswer(state, 'AMZ', 'q1', false);
  assert.deepEqual(state.answers.AMZ, {q1: false});
  assert.equal(core.diagnosis(state).AMZ.tier, 'Beginner');
});

test('only selected platforms are diagnosed, and each gets its own tier', () => {
  let state = withPlatforms('TT', 'AMZ'); // 선택 순서와 상관없이 Amazon → Meta → Shopify → TikTok 순서
  assert.deepEqual(state.platforms, ['AMZ', 'TT']);
  assert.equal(core.allDecided(state), false);
  state = pick(pick(state, 'AMZ', PATHS.Pro), 'TT', PATHS.Beginner1);
  assert.equal(core.allDecided(state), true);
  assert.deepEqual(Object.fromEntries(Object.entries(core.diagnosis(state)).map(([id, d]) => [id, d.tier])), {AMZ: 'Pro', TT: 'Beginner'});
  assert.equal(core.commonTier(state), 'Pro');
  assert.equal(core.diagnosis(state).META, undefined);
  state = core.togglePlatform(state, 'TT');
  assert.deepEqual(state.platforms, ['AMZ']);
  assert.equal(state.answers.TT, undefined);
});

test('quote lines come from each platform\'s own tier; shared items follow the highest tier; Option is ignored', () => {
  const state = pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', PATHS.Starter2), 'META', PATHS.Pro);
  const quote = core.buildQuote(catalog, state);
  assert.deepEqual(quote.tiers, {AMZ: 'Starter', META: 'Pro', COMMON: 'Pro'});
  const owners = Object.fromEntries(quote.lines.map(l => [l.itemId, l.owner]));
  assert.deepEqual(owners, {'S-ST': 'COMMON', 'P-AMZ-OPS': 'AMZ', 'S-AMZ-FEE': 'AMZ', 'S-AMZ-THUMB': 'AMZ', 'S-SD-EDIT': 'COMMON', 'S-META-OPS': 'META'});
  assert.ok(!quote.lines.some(l => l.itemId === 'S-TT-SNS' || l.itemId === 'S-SHP-PLAN'), '고르지 않은 플랫폼은 견적에 없음');
});

test('a platform whose tier has no matching items is reported instead of silently dropped', () => {
  const state = pick(withPlatforms('META'), 'META', PATHS.Beginner1);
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
  const state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Pro);
  const quote = core.buildQuote(described, state);
  assert.ok(quote.lines.length > 0);
  assert.ok(quote.lines.every(l => l.details === undefined));
  const sheet = readZip(buildQuoteXlsx(quote, {date: new Date(2026, 11, 10)}))['xl/worksheets/sheet1.xml'];
  assert.doesNotMatch(sheet, /설명문|패키지 설명문|구성:|혜택/);
  assert.match(sheet, /아마존 종합 운영/); // 이름은 그대로
});

test('quantities follow 계약 기간, SKU and 최소 단위', () => {
  let state = pick(withPlatforms('AMZ', 'TT'), 'AMZ', PATHS.Master);
  state = pick(state, 'TT', PATHS.Master);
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
  assert.equal(core.setSku(state, 0).sku, 1); // 범위 보정
  assert.equal(core.setMonths(state, 999).months, 36);
});

test('Pro and Master allow per-service quantity (snapped to 최소 단위), removing and adding; Starter and Beginner are fixed', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Pro);
  state = core.setQuantity(state, 'AMZ', 'S-SD-EDIT', 45); // 20 단위로 맞춰져 40
  state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 3);
  state = core.removeLine(state, 'AMZ', 'S-AMZ-FEE');
  state = core.addLine(state, 'AMZ', 'S-AMZ-ADD');
  let quote = core.buildQuote(catalog, state);
  const lines = Object.fromEntries(quote.lines.map(l => [l.itemId, l]));
  assert.equal(lines['P-AMZ-OPS'].qty, 3);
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

  const fixed = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Starter2);
  let edited = core.removeLine(core.addLine(core.setQuantity(fixed, 'AMZ', 'P-AMZ-OPS', 9), 'AMZ', 'S-AMZ-ADD'), 'AMZ', 'S-AMZ-FEE');
  quote = core.buildQuote(catalog, edited);
  assert.ok(quote.lines.every(l => l.locked));
  assert.equal(quote.lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 6);
  assert.ok(quote.lines.some(l => l.itemId === 'S-AMZ-FEE') && !quote.lines.some(l => l.itemId === 'S-AMZ-ADD'));
  assert.deepEqual(core.addableItems(catalog, edited, quote), []);
  // 고정 티어에서도 상단 SKU·개월 입력은 반영됨
  assert.equal(core.buildQuote(catalog, core.setMonths(edited, 10)).lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 10);
});

test('edits made at one tier are discarded when the platform\'s tier changes', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Pro);
  state = core.removeLine(core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 3), 'AMZ', 'S-AMZ-FEE');
  state = core.setAnswer(state, 'AMZ', 'q5', true); // Pro → Master
  assert.equal(state.edits.AMZ, undefined);
  assert.equal(core.buildQuote(catalog, state).lines.find(l => l.itemId === 'P-AMZ-OPS').qty, 6);
  const withEdit = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 4);
  assert.equal(core.setAnswer(withEdit, 'AMZ', 'q1', true).edits.AMZ.qty['P-AMZ-OPS'], 4, '같은 티어로 다시 답하면 유지');
});

test('totals: 공급가액 counts numbers only, text prices are 별도 정산/포함, VAT is 10%', () => {
  const state = core.setMonths(pick(withPlatforms('AMZ'), 'AMZ', PATHS.Master), 6);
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
  const state = pick(withPlatforms('AMZ', 'SHP'), 'AMZ', PATHS.Pro);
  const quote = core.buildQuote(catalog, pick(state, 'SHP', PATHS.Pro));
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
  let state = pick(withPlatforms('AMZ', 'SHP'), 'AMZ', PATHS.Pro);
  state = core.setMonths(pick(state, 'SHP', PATHS.Master), 6);
  state = core.setQuantity(state, 'AMZ', 'P-AMZ-OPS', 3);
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
  // 개월수에 맞춘 줄은 C12 와 연결되고, 직접 바꾼 줄(3)은 숫자로 남음
  assert.match(sheet, /<f>\$C\$12<\/f>/);
  const packRow = quote.lines.findIndex(l => l.itemId === 'P-AMZ-OPS');
  assert.ok(packRow >= 0);
  assert.match(sheet, /<c r="H\d+"[^>]*><v>3<\/v><\/c>/);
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
  const small = core.buildQuote(catalog, pick(withPlatforms('AMZ'), 'AMZ', PATHS.Starter1));
  const big = core.buildQuote(catalog, pick(pick(withPlatforms('AMZ', 'META'), 'AMZ', PATHS.Master), 'META', PATHS.Master));
  const a = buildQuoteSheet(small).layout, b = buildQuoteSheet(big).layout;
  assert.ok(b.supplyRow > a.supplyRow);
  assert.ok(a.supplyRow > 15);
});

test('an empty quote still produces a valid sheet', () => {
  const quote = core.buildQuote(catalog, pick(withPlatforms('META'), 'META', PATHS.Beginner1));
  const files = readZip(buildQuoteXlsx(quote));
  assert.match(files['xl/worksheets/sheet1.xml'], /<f>0<\/f>/);
});

test('real snapshot: every platform at every tier builds a consistent quote and workbook', () => {
  const snapshot = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
  for (const [name, answers] of Object.entries(PATHS)) {
    const state = core.setMonths(core.setSku(['AMZ', 'META', 'SHP', 'TT'].reduce((s, id) => pick(core.togglePlatform(s, id), id, answers), core.newState()), 4), 8);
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
  s = pick(s, 'AMZ', PATHS.Pro); s = pick(s, 'META', PATHS.Starter1); s = pick(s, 'TT', PATHS.Beginner1);
  return s;
};

test('Pro·Master 가 하나라도 있으면 모든 서비스를 더 담을 수 있고, Beginner·Starter 만 있으면 못 담는다', () => {
  const state = mixed();
  const quote = core.buildQuote(catalog, state);
  const list = core.addableItems(catalog, state, quote);
  const quoted = new Set(quote.lines.map(l => l.itemId));
  assert.ok(list.length > 0 && list.every(a => !quoted.has(a.itemId)), '이미 담긴 서비스는 목록에 없어요');
  const platforms = new Set(list.map(a => a.platform));
  assert.ok(['META', 'TT', 'SHP'].every(p => platforms.has(p)), '선택하지 않은 채널(Shopify)과 낮은 단계 채널(Meta·TikTok)의 서비스도 담을 수 있어요');
  const lowOnly = pick(pick(withPlatforms('META', 'TT'), 'META', PATHS.Starter1), 'TT', PATHS.Beginner1);
  assert.deepEqual(core.addableItems(catalog, lowOnly), []);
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

test('다음 단계 미리보기: 실제 시트 값만 쓰고, 바꿔도 진단은 그대로이며, 답을 바꾸면 풀린다', () => {
  let state = mixed();
  const previews = core.upgradePreviews(catalog, state);
  const meta = previews.find(p => p.owner === 'META');
  assert.equal(meta.from, 'Starter'); assert.equal(meta.to, 'Pro');
  assert.equal(meta.editableGain, true);
  assert.deepEqual(meta.added.map(a => a.itemId), ['S-META-OPS']);
  assert.equal(meta.delta, 12000000); // 공급가액 차이 = 2,000,000 × 6개월
  assert.equal(meta.supplyAfter - meta.supplyBefore, meta.delta);
  const amz = previews.find(p => p.owner === 'AMZ');
  assert.equal(amz.to, 'Master');
  assert.ok(amz.added.some(a => a.itemId === 'S-SD-COST'));
  // Beginner → Starter 는 바뀌는 게 없으니 건너뛰고, 달라지는 첫 단계를 보여 줘요
  const tt = previews.find(p => p.owner === 'TT');
  assert.equal(tt.from, 'Beginner'); assert.notEqual(tt.to, 'Starter');
  assert.ok(tt.added.length > 0 || tt.editableGain);
  state = core.setUpgrade(state, 'META', 'Pro');
  const quote = core.buildQuote(catalog, state);
  assert.equal(quote.tiers.META, 'Pro'); assert.equal(quote.diagnosed.META, 'Starter');
  assert.ok(quote.lines.some(l => l.itemId === 'S-META-OPS'));
  assert.equal(core.upgradePreviews(catalog, state).find(p => p.owner === 'META').from, 'Pro'); // 다음 제안은 Pro 에서 시작
  state = core.setAnswer(state, 'META', 'q3', false); // 진단이 바뀌면 업그레이드는 풀려요
  assert.deepEqual(state.upgrades, {});
  state = core.setUpgrade(core.setAnswer(state, 'META', 'q3', true), 'META', 'Pro');
  assert.equal(core.buildQuote(catalog, core.clearUpgrade(state, 'META')).tiers.META, 'Starter');
  assert.equal(core.setUpgrade(state, 'META', 'Beginner').upgrades.META, undefined, '진단보다 낮은 단계로는 못 바꿔요');
});

test('모두 Master 이면 보여 줄 다음 단계가 없다', () => {
  const state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Master);
  assert.deepEqual(core.upgradePreviews(catalog, state), []);
});

test('다음 단계로 바꾸면 직접 고친 내용은 기본 구성으로 돌아가고, 미리보기가 그걸 알려 준다', () => {
  let state = pick(withPlatforms('AMZ'), 'AMZ', PATHS.Pro);
  const first = core.buildQuote(catalog, state).lines.find(l => l.owner === 'AMZ' && !l.locked);
  state = core.removeLine(state, 'AMZ', first.itemId);
  assert.equal(core.upgradePreviews(catalog, state).find(p => p.owner === 'AMZ').hasEdits, true);
  state = core.setUpgrade(state, 'AMZ', 'Master');
  assert.ok(core.buildQuote(catalog, state).lines.some(l => l.itemId === first.itemId));
});
