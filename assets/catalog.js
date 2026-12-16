export const SHEET_ID = '1ZTMNFVlRzYNNPVlv6gaKygb7oi2-6jbk5MrBJ0exwJE';
export const SHEETS = [
  {name: 'SERVICE', gid: '1688265588'},
  {name: '[M]PACKAGE', gid: '2019140592'},
  {name: 'PACKAGE', gid: '916387117'},
  {name: '[M]TIER', gid: '1544907718'},
  {name: 'TIER', gid: '2081202777'},
];
// SKU 개수를 따라가는 항목(이름 패턴). 수량이 SKU 수로 정해져서 TIER 칸에 개수를 따로 쓸 수 없어요.
export const SKU_LINKED = /SKU|ThumbNail\s*디자인|A\+\s*Contents\s*디자인|PSD/i; // PSD 원본 제공도 SKU 개수를 따라요
export const isSkuLinked = item => item.billing === 'PER_UNIT' && SKU_LINKED.test(`${item.title} ${item.description}`);
export const DISCOUNT_SHEET = 'DISCOUNT'; // 선택 탭: 수량·기간이 늘수록 더 해 주는 할인 (없어도 견적은 동작해요)
export const BILLING_LABELS = {ONE_TIME: '일회성', MONTHLY: '월 정액', PER_UNIT: '단위당', PERFORMANCE: '성과 수수료', AT_COST: '실비', CUSTOM: '별도 협의'};
const text = value => String(value ?? '').trim();

// 시트의 분류 칸은 코드(ST, AMZ…)로 적혀 있어요. 화면에는 고객이 알아볼 수 있는 한글 이름을 보여 줍니다.
// 예전처럼 한글(전략, 아마존…)이 적혀 있어도 같은 분류로 봅니다.
export const CATEGORY_LABELS = {ST: '전략', CT: '콘텐츠', SD: '시딩', ETC: '기타', AMZ: '아마존', META: '메타', SHP: '쇼피파이', TT: '틱톡'};
const CATEGORY_ALIASES = {st: 'ST', 전략: 'ST', ct: 'CT', 콘텐츠: 'CT', sd: 'SD', 시딩: 'SD', etc: 'ETC', 기타: 'ETC', amz: 'AMZ', 아마존: 'AMZ', amazon: 'AMZ', meta: 'META', 메타: 'META', shp: 'SHP', 쇼피파이: 'SHP', shopify: 'SHP', tt: 'TT', 틱톡: 'TT', 틱톡샵: 'TT', tiktok: 'TT'};
// fallback: 모르는 분류를 어떻게 할지. 기본 'ETC'(견적 계산용: 기타로 묶기), null 이면 적힌 글자 그대로(목록 화면용: 새 분류가 생겨도 안 사라짐)
export function categoryCode(value, fallback = 'ETC') {
  const raw = String(value ?? '').trim();
  return CATEGORY_ALIASES[raw.toLowerCase()] || (fallback === null ? raw : fallback);
}
export const categoryName = value => { const code = categoryCode(value, null); return CATEGORY_LABELS[code] || code; };

// 티어 안내 문구. 시트 [M]TIER 의 '설명' 칸이 채워지면 그 값을 우선 쓰고, 비어 있으면 아래 기본 문구를 보여 줍니다.
export const TIER_COPY = {
  Master: {lead: '확장 단계', text: '전담 체계로 여러 채널을 함께 키워요. 구성과 수량을 자유롭게 조절할 수 있어요.'},
  Pro: {lead: '성장 단계', text: '필요한 서비스를 직접 고르고 수량도 조절할 수 있어요.'},
  Starter: {lead: '판매를 막 시작하는 단계', text: '정해진 구성으로 빠르게 시작해요.'},
  Beginner: {lead: '처음 시작하는 단계', text: '계정 만들기와 기본 세팅부터, 정해진 구성으로 함께해요.'},
  Option: {lead: '필요할 때 더하는 서비스', text: '티어와 별개로, 필요한 만큼 골라 더할 수 있는 서비스예요.'},
};
export const tierLead = name => TIER_COPY[name]?.lead || '';
export const tierText = (name, description = '') => String(description || '').trim() || TIER_COPY[name]?.text || '';

export function numeric(value) {
  if (value === '' || value == null || typeof value === 'boolean') return null;
  const clean = text(value).replace(/[,₩원\s]/g, '').replace(/−/g, '-');
  if (!/^-?\d+(?:\.\d+)?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export function parseCSV(input) {
  const rows = []; let row = [], cell = '', quoted = false;
  const source = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(cell); cell = '';
      if (ch !== ',') {
        rows.push(row); row = [];
        if (ch === '\r' && source[i + 1] === '\n') i++;
      }
    } else cell += ch;
  }
  if (quoted) throw Error('CSV 따옴표가 닫히지 않았습니다');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function table(rows, name, titleHeader = '항목명') {
  if (!Array.isArray(rows)) throw Error(`${name}: 시트 데이터가 없습니다`);
  const start = rows.findIndex(r => r.map(text).includes('활성화') && r.map(text).includes(titleHeader));
  if (start < 0) throw Error(`${name}: 필수 헤더를 찾을 수 없습니다`);
  const headers = rows[start].map(text);
  for (const column of ['활성화', '코드', titleHeader]) {
    if (headers.filter(h => h === column).length !== 1) throw Error(`${name}: ${column} 헤더를 확인하세요`);
  }
  const index = column => { const i = headers.indexOf(column); if (i < 0) throw Error(`${name}: ${column} 열이 없습니다`); return i; };
  const get = (row, column) => {
    const value = row[index(column)] ?? '';
    if (/^#(?:REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|ERROR!)/.test(text(value))) throw Error(`${name}: ${column} 수식 오류 (${value})`);
    return value;
  };
  const body = rows.slice(start + 1).filter(r => text(get(r, titleHeader)));
  // 코드 is the only unique key. 번호 may repeat across categories (e.g. 001-S-ST, 001-S-AMZ).
  const seen = new Set();
  for (const row of body) {
    const code = text(get(row, '코드'));
    if (!code) throw Error(`${name}: 코드가 비어 있습니다 (${text(get(row, titleHeader))})`);
    if (seen.has(code)) throw Error(`${name}: 코드 중복 (${code})`);
    seen.add(code);
    flag(get(row, '활성화'), `${name} ${code} 활성화`);
  }
  return {headers, rows: body, get, index};
}

function flag(value, label) {
  if (['', '0'].includes(text(value))) return false;
  if (text(value) === '1') return true;
  throw Error(`${label}: 0 또는 1을 입력하세요`);
}

function quantity(value, label) {
  if (text(value) === '') return 0;
  const number = numeric(value);
  if (number === null || number < 0 || !Number.isInteger(number)) throw Error(`${label}: 포함 수량이 올바르지 않습니다`);
  return number;
}

function priceFields(t, row) {
  const rawPrice = text(t.get(row, '단가 (원)'));
  const price = numeric(rawPrice);
  if (price !== null && price < 0) throw Error('단가는 음수일 수 없습니다');
  const benefitApplied = t.headers.includes('혜택 적용') && flag(t.get(row, '혜택 적용'), '혜택 적용');
  const amount = t.headers.includes('혜택 할인액 (원)') ? numeric(t.get(row, '혜택 할인액 (원)')) : null;
  if (benefitApplied && (amount === null || amount > 0)) throw Error('혜택 할인액은 0 이하의 숫자로 입력하세요');
  const discount = benefitApplied ? amount : 0;
  if (price !== null && price + discount < 0) throw Error('혜택 할인액이 단가보다 큽니다');
  return {price, priceText: price === null ? rawPrice : '', benefitApplied, discount, netPrice: price === null ? null : price + discount};
}

function itemFromRow(t, row, type) {
  const billing = text(t.get(row, '과금 방식'));
  if (!BILLING_LABELS[billing]) throw Error(`알 수 없는 과금 방식: ${billing}`);
  const code = text(t.get(row, '코드'));
  return {
    id: code, code, type,
    title: text(t.get(row, '항목명')), category: text(t.get(row, '분류')),
    description: text(t.get(row, '설명')), billing, minimum: text(t.get(row, '최소 단위')),
    ...priceFields(t, row),
  };
}

function active(t, row) { return flag(t.get(row, '활성화'), '활성화'); }

function tierList(tm) { return tm.rows.filter(r => active(tm, r)).map(r => ({id: text(tm.get(r, '코드')), name: text(tm.get(r, '티어명')), description: text(tm.get(r, '설명'))})); }
// 메인 페이지는 티어 이름·설명만 필요해서 [M]TIER 시트 하나만 읽어 같은 규칙으로 해석합니다.
export function parseTierSheet(rows) {
  const tiers = tierList(table(rows, '[M]TIER', '티어명'));
  if (!tiers.length) throw Error('티어 목록이 비어 있습니다');
  return tiers;
}

// Every sheet is linked by its unique 코드 (e.g. 261210-001-S-AMZ). 번호 is display-only.
// DISCOUNT 탭: 서비스(또는 패키지) 코드 하나에 구간이 여러 줄. 헤더는 활성화 / 코드 / 항목명(참고, 선택) / 이상 / 할인율 (%) / 메모(선택).
//   이상 = 수량(단위당 항목) 또는 개월수(월 항목)가 이 값 이상이면, 그 줄 전체 수량에 할인율을 적용해요. 닿은 구간 중 가장 높은 하나만 써요.
// 탭이 없거나 헤더가 다르면 규칙이 없는 것으로 보고(견적은 그대로 동작), 탭이 있는데 값이 잘못되면 오류로 멈춰서 잘못된 가격이 나가지 않게 해요.
const squash = value => text(value).replace(/\s+/g, '');
export function parseVolumeRules(rows, items = []) {
  if (!Array.isArray(rows)) return [];
  const start = rows.findIndex(r => { const h = r.map(squash); return h.includes('활성화') && h.includes('코드') && h.some(c => c.startsWith('이상')) && h.some(c => c.startsWith('할인율')); });
  if (start < 0) return [];
  const headers = rows[start].map(squash);
  const col = (...names) => headers.findIndex(h => names.some(n => h === n || h.startsWith(n)));
  const at = {active: col('활성화'), code: col('코드'), title: col('항목명'), from: col('이상'), rate: col('할인율'), note: col('메모', '안내')};
  const itemMap = new Map(items.map(i => [i.id, i]));
  const rules = [], seen = new Set();
  for (const row of rows.slice(start + 1)) {
    const cell = i => (i < 0 ? '' : text(row[i]));
    if (![at.code, at.from, at.rate].some(i => cell(i))) continue; // 빈 줄
    const code = cell(at.code), label = `DISCOUNT ${code || '(코드 없음)'}`;
    if (/^#(?:REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|ERROR!)/.test([cell(at.from), cell(at.rate)].join(' '))) throw Error(`${label}: 수식 오류`);
    if (!flag(cell(at.active), `${label} 활성화`)) continue;
    const item = itemMap.get(code);
    if (!item) throw Error(`${label}: SERVICE·PACKAGE에 없는 코드예요 (쓰지 않는 줄은 활성화를 0으로 두세요)`);
    if (cell(at.title) && cell(at.title) !== item.title) throw Error(`${label}: 항목명이 원본(${item.title})과 달라요`);
    const from = numeric(cell(at.from));
    if (from === null || !Number.isInteger(from) || from < 2) throw Error(`${label}: '이상'은 2 이상의 정수로 적어 주세요`);
    // 5, 5%, 0.05 는 모두 5% 예요. 구글 시트는 퍼센트 칸을 0.05 로 내보내기도 해서, 퍼센트 기호 없이 0 과 1 사이 숫자면 비율(0.05 = 5%)로 읽어요.
    const raw = cell(at.rate), parsed = numeric(raw.replace('%', ''));
    const rate = parsed !== null && !raw.includes('%') && parsed > 0 && parsed < 1 ? Math.round(parsed * 1e6) / 1e4 : parsed;
    if (rate === null || rate <= 0 || rate >= 100) throw Error(`${label}: 할인율은 0보다 크고 100보다 작은 숫자예요 (예: 5, 5% 또는 0.05)`);
    if (seen.has(`${code}|${from}`)) throw Error(`${label}: 같은 '이상' 값(${from})이 두 번 있어요`);
    seen.add(`${code}|${from}`);
    rules.push({code, from, rate, note: cell(at.note)});
  }
  checkRulesRise(rules);
  return rules.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.from - b.from));
}
// 많이 살수록 할인율이 같거나 커야 해요 (40개 5%, 100개 3% 같은 입력 실수를 막아요).
function checkRulesRise(rules) {
  const byCode = new Map();
  for (const r of [...rules].sort((a, b) => a.from - b.from)) {
    const prev = byCode.get(r.code);
    if (prev && r.rate < prev.rate) throw Error(`DISCOUNT ${r.code}: ${r.from} 이상(${r.rate}%)이 ${prev.from} 이상(${prev.rate}%)보다 할인율이 낮아요`);
    byCode.set(r.code, r);
  }
}

export function buildCatalog(source, updatedAt = new Date().toISOString()) {
  const st = table(source.SERVICE, 'SERVICE');
  const pm = table(source['[M]PACKAGE'], '[M]PACKAGE');
  const pc = table(source.PACKAGE, 'PACKAGE');
  const tm = table(source['[M]TIER'], '[M]TIER', '티어명');
  const tr = table(source.TIER, 'TIER');
  const services = st.rows.filter(r => active(st, r)).map(r => itemFromRow(st, r, 'SERVICE'));
  const packages = pm.rows.filter(r => active(pm, r)).map(r => ({...itemFromRow(pm, r, 'PACKAGE'), components: []}));
  const tiers = tierList(tm);
  if (!services.length || !packages.length || !tiers.length) throw Error('서비스·패키지·티어 중 비어 있는 목록이 있습니다');
  for (const [label, list, key] of [['패키지', packages, 'title'], ['티어', tiers, 'name']]) {
    if (new Set(list.map(v => v[key])).size !== list.length) throw Error(`${label} 이름이 중복되었습니다`);
  }
  const serviceMap = new Map(services.map(s => [s.id, s]));
  for (const p of packages) pc.index(p.title);
  for (const row of pc.rows) {
    if (!active(pc, row)) continue;
    const service = serviceMap.get(text(pc.get(row, '코드')));
    if (!service) continue;
    if (service.title !== text(pc.get(row, '항목명'))) throw Error('SERVICE와 PACKAGE 항목이 일치하지 않습니다');
    for (const p of packages) {
      const count = quantity(pc.get(row, p.title), p.title);
      if (count) p.components.push({serviceId: service.id, quantity: count, ...priceFields(pc, row)});
    }
  }
  const all = [...packages, ...services];
  const itemMap = new Map(all.map(item => [item.id, item]));
  const assignments = [];
  for (const tier of tiers) tr.index(tier.name);
  for (const row of tr.rows) {
    const type = text(tr.get(row, 'TYPE'));
    if (!['PACKAGE', 'SERVICE'].includes(type)) throw Error(`TIER TYPE을 확인하세요: ${type}`);
    if (!active(tr, row)) continue;
    const id = text(tr.get(row, '코드'));
    const item = itemMap.get(id);
    if (!item) continue;
    if (item.type !== type) throw Error(`TIER TYPE과 코드가 맞지 않습니다: ${id} (${type})`);
    if (item.title !== text(tr.get(row, '항목명'))) throw Error('TIER 항목명과 원본이 일치하지 않습니다');
    const pricing = priceFields(tr, row);
    if (type === 'PACKAGE') {
      // 패키지 혜택은 TIER 패키지 행의 값 하나가 기준이에요(한 번만 적용). 구성 서비스의 혜택을 더한 값과 같을 필요는 없어요.
      // 예) 기본 포함(무가 시딩 40건 등)은 패키지 가격에 들어 있어서 그 혜택을 따로 더하지 않아요. 가격은 [M]PACKAGE 와 TIER 가 같아야 해요.
      if (pricing.price !== item.price || pricing.priceText !== item.priceText) throw Error(`${item.title}: [M]PACKAGE 와 TIER 의 패키지 단가가 서로 달라요`);
      Object.assign(item, pricing);
    }
    // TIER 칸의 숫자 = 그 티어가 제안하는 개수 (0·빈칸 = 없음, 1 = 기본 수량, 2 이상 = 그 개수). 개월수·SKU 수를 따르는 항목은 0 또는 1만 쓸 수 있어요.
    const quantities = tiers.map(tier => quantity(tr.get(row, tier.name), tier.name));
    if (quantities.some(q => q > 1)) {
      if (item.billing === 'MONTHLY' || item.billing === 'PERFORMANCE') throw Error(`${item.title}: 월 정액·성과 수수료 항목은 TIER에 0 또는 1만 쓸 수 있어요 (수량은 계약 기간을 따라요)`);
      if (isSkuLinked(item)) throw Error(`${item.title}: SKU 연동 항목은 TIER에 0 또는 1만 쓸 수 있어요 (수량은 SKU 개수를 따라요)`);
    }
    assignments.push({itemId: id, ...pricing, quantities});
  }
  if (packages.some(p => !assignments.some(a => a.itemId === p.id))) throw Error('TIER에서 활성 패키지 행이 누락되었습니다');
  const volumeRules = parseVolumeRules(source[DISCOUNT_SHEET], all);
  const catalog = {version: 2, updatedAt, services, packages, tiers, assignments, volumeRules};
  validateCatalog(catalog);
  return catalog;
}

export function validateCatalog(data) {
  if (data?.version !== 2 || !Number.isFinite(Date.parse(data.updatedAt))) throw Error('견적 데이터 버전 또는 날짜가 올바르지 않습니다');
  for (const name of ['services', 'packages', 'tiers', 'assignments']) if (!Array.isArray(data[name])) throw Error('견적 목록이 없습니다');
  if (!data.services.length || !data.packages.length || !data.tiers.length) throw Error('빈 견적 목록');
  const ids = new Set([...data.services, ...data.packages].map(item => item.id));
  if (ids.size !== data.services.length + data.packages.length) throw Error('중복 항목');
  if (new Set(data.assignments.map(a => a.itemId)).size !== data.assignments.length) throw Error('중복 티어 배치');
  for (const a of data.assignments) {
    if (!ids.has(a.itemId) || a.quantities.length !== data.tiers.length || a.quantities.some(q => !Number.isInteger(q) || q < 0)) throw Error('잘못된 티어 배치');
  }
  if (data.volumeRules !== undefined) { // 옛 저장본에는 없을 수 있어요
    if (!Array.isArray(data.volumeRules)) throw Error('수량 할인 목록이 올바르지 않습니다');
    for (const r of data.volumeRules) if (!ids.has(r.code) || !Number.isInteger(r.from) || r.from < 2 || !(r.rate > 0 && r.rate < 100)) throw Error('잘못된 수량 할인');
  }
  for (const p of data.packages) for (const c of p.components) if (!data.services.some(s => s.id === c.serviceId) || !Number.isInteger(c.quantity) || c.quantity < 1) throw Error('잘못된 패키지 구성');
  return data;
}

// Accepts a tier code, a tier name (Master) or a 1-based order (1 = first active tier in [M]TIER).
// The home page links Tier 1~5 cards by order, so Tier 1 = Master, Tier 2 = Pro, ...
export function resolveTierId(catalog, value) {
  const wanted = String(value ?? '').trim();
  if (!wanted || wanted === 'all') return 'all';
  const tiers = catalog?.tiers || [];
  if (tiers.some(t => t.id === wanted)) return wanted;
  const byName = tiers.find(t => t.name.toLocaleLowerCase() === wanted.toLocaleLowerCase());
  if (byName) return byName.id;
  if (/^\d+$/.test(wanted) && tiers[Number(wanted) - 1]) return tiers[Number(wanted) - 1].id;
  return 'all';
}

export function tierMembership(catalog, itemId, tierId) {
  const tierIndex = catalog.tiers.findIndex(t => t.id === String(tierId));
  if (tierIndex < 0) return {direct: 0, via: []};
  const direct = catalog.assignments.find(a => a.itemId === itemId)?.quantities[tierIndex] || 0;
  const via = catalog.packages.flatMap(p => {
    const component = p.components.find(c => c.serviceId === itemId);
    const packageCount = catalog.assignments.find(a => a.itemId === p.id)?.quantities[tierIndex] || 0;
    return component && packageCount ? [{packageId: p.id, title: p.title, quantity: component.quantity * packageCount}] : [];
  });
  return {direct, via};
}

export function filterItems(catalog, {view = 'services', category = '전체', tier = 'all', query = ''} = {}) {
  const items = view === 'packages' ? catalog.packages : view === 'tiers' ? [...catalog.packages, ...catalog.services] : catalog.services;
  const needle = query.normalize('NFKC').toLocaleLowerCase().trim();
  return items.filter(item => {
    if (category !== '전체' && categoryCode(item.category, null) !== categoryCode(category, null)) return false;
    if (tier !== 'all') { const m = tierMembership(catalog, item.id, tier); if (!m.direct && !m.via.length) return false; }
    const children = item.components?.map(c => catalog.services.find(s => s.id === c.serviceId)?.title).join(' ') || '';
    return !needle || [item.title, item.category, categoryName(item.category), item.description, item.code, children].join(' ').normalize('NFKC').toLocaleLowerCase().includes(needle);
  });
}

export function won(value) { return `${new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 3}).format(value / 10000)}만원`; }

export function priceSummary(item) {
  if (item.billing === 'AT_COST') return {text: item.priceText || '실비 별도', unit: '', note: '실제 발생 비용 기준', kind: 'text'};
  if (item.billing === 'CUSTOM') return {text: item.priceText || '별도 협의', unit: '', note: '진행 조건에 따라 협의', kind: 'text'};
  if (item.netPrice === null) return {text: item.priceText || '별도 문의', unit: '', note: BILLING_LABELS[item.billing], kind: 'text'};
  const unit = item.billing === 'MONTHLY' ? '/ 월' : item.billing === 'PER_UNIT' ? '/ 개' : '';
  return {text: item.netPrice === 0 ? (item.discount < 0 ? '혜택 제공' : '0원') : won(item.netPrice), unit, note: item.discount < 0 ? `${won(-item.discount)} 혜택 할인 적용` : BILLING_LABELS[item.billing], kind: 'price'};
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}
