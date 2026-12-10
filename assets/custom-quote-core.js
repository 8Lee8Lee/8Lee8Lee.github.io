// 맞춤 견적 — 질문 → 플랫폼별 티어 판정 → 견적 계산. 화면(DOM)과 무관한 순수 로직입니다.
// 목업 단계: 실제 개발 시 이 파일의 규칙(질문 흐름, 티어 판정, 수량 계산)만 서버/앱으로 옮기면 됩니다.
import {BILLING_LABELS} from './catalog.js';

export const PLATFORMS = [
  {id: 'AMZ', label: 'Amazon', categories: ['AMZ'], blurb: '아마존 스토어에서 판매'},
  {id: 'META', label: 'Meta', categories: ['META'], blurb: '페이스북·인스타그램 광고'},
  {id: 'SHP', label: 'Shopify', categories: ['SHP'], blurb: '자사몰(Shopify)로 판매'},
  {id: 'TT', label: 'TikTok', categories: ['TT'], blurb: 'TikTok Shop·광고'},
];
export const COMMON_CATEGORIES = ['ST', 'CT', 'SD', 'ETC']; // 어느 플랫폼에도 속하지 않는 공통 항목
export const TIER_ORDER = ['Beginner', 'Starter', 'Pro', 'Master']; // 낮은 단계 → 높은 단계. Option 은 티어가 아니라 제외.
export const FIXED_TIERS = ['Beginner', 'Starter']; // 구성 고정 (수정·추가 불가)
export const VAT_RATE = 0.1;
export const LIMITS = {sku: {min: 1, max: 999}, months: {min: 1, max: 36}};
export const DEFAULTS = {sku: 3, months: 6};

export const CATEGORY_LABELS = {ST: '전략', CT: '콘텐츠', SD: '시딩', ETC: '기타', AMZ: '아마존', META: '메타', SHP: '쇼피파이', TT: '틱톡'};
const CATEGORY_ALIASES = {st: 'ST', 전략: 'ST', ct: 'CT', 콘텐츠: 'CT', sd: 'SD', 시딩: 'SD', etc: 'ETC', 기타: 'ETC', amz: 'AMZ', 아마존: 'AMZ', amazon: 'AMZ', meta: 'META', 메타: 'META', shp: 'SHP', 쇼피파이: 'SHP', shopify: 'SHP', tt: 'TT', 틱톡: 'TT', 틱톡샵: 'TT', tiktok: 'TT'};
// 시트의 분류 칸이 코드(AMZ)여도, 예전처럼 한글(아마존)이어도 같은 분류로 봅니다.
export function categoryCode(value) { return CATEGORY_ALIASES[String(value ?? '').trim().toLowerCase()] || 'ETC'; }
export const categoryLabel = value => CATEGORY_LABELS[categoryCode(value)];
const GROUP_ORDER = ['ST', 'AMZ', 'META', 'TT', 'CT', 'SD', 'ETC', 'SHP'];
const SHOPIFY_SECTION = ['SHP']; // 견적서 둘째 구역(자사 웹사이트)에 들어가는 분류

const platformById = id => PLATFORMS.find(p => p.id === id);
const rank = tier => TIER_ORDER.indexOf(tier);
export const isEditableTier = tier => rank(tier) >= rank('Pro');
export const ownerOfCategory = category => PLATFORMS.find(p => p.categories.includes(categoryCode(category)))?.id || 'COMMON';

// ───────── 1. 질문 ─────────
// 흐름:  q1(계정) 아니오 → Beginner
//        q1 네 → q2(판매 중?)
//          q2 아니오 → q3(시작 준비?)  아니오 → Beginner / 네 → [q31] → Starter
//          q2 네     → q4(정기 점검·개선?) 아니오 → Starter / 네 → q5(담당자·목표·프로세스?) 아니오 → Pro / 네 → Master
// q31 은 Amazon + Meta 를 함께 고른 경우에만 Amazon 에서 묻습니다 (티어에는 영향 없음).
const COPY = {
  AMZ: {
    q1: ['아마존 셀러 계정이 만들어져 있나요?', 'Seller Central(셀러센트럴)에 로그인할 수 있으면 “네”예요.'],
    q2: ['지금 아마존에서 실제로 판매하고 있나요?', '주문이 한 번이라도 들어온 적이 있으면 “네”를 골라 주세요.'],
    q3: ['곧 아마존 판매를 시작할 준비가 되어 있나요?', '판매할 제품, 재고(또는 입고 계획), 판매 가격이 정해져 있으면 “네”예요.'],
    q31: ['아마존으로 연결할 광고용 소개 페이지(Shopify)가 준비되어 있나요?', 'Meta 광고를 아마존 상품으로 보내려면 사이에 소개 페이지가 필요해요.'],
  },
  META: {
    q1: ['Meta 광고 계정(비즈니스 관리자)이 있나요?', '페이스북·인스타그램에 광고를 올릴 수 있는 계정이에요.'],
    q2: ['지금 Meta 광고로 실제 판매가 일어나고 있나요?', '광고를 보고 들어온 주문이 있으면 “네”예요.'],
    q3: ['곧 Meta 광고를 시작할 준비가 되어 있나요?', '광고에 쓸 사진·영상, 광고비, 연결할 판매 페이지가 있으면 “네”예요.'],
  },
  SHP: {
    q1: ['Shopify 스토어가 만들어져 있나요?', '내 쇼핑몰 주소로 접속되는 Shopify 스토어가 있으면 “네”예요.'],
    q2: ['그 스토어에서 실제로 판매하고 있나요?', '주문이 한 번이라도 들어온 적이 있으면 “네”를 골라 주세요.'],
    q3: ['곧 Shopify 판매를 시작할 준비가 되어 있나요?', '판매할 제품, 가격, 결제·배송 설정이 정해져 있으면 “네”예요.'],
  },
  TT: {
    q1: ['TikTok Shop 셀러 계정이 있나요?', 'TikTok Shop 셀러센터에 로그인할 수 있으면 “네”예요.'],
    q2: ['지금 TikTok Shop에서 실제로 판매하고 있나요?', '주문이 한 번이라도 들어온 적이 있으면 “네”를 골라 주세요.'],
    q3: ['곧 TikTok Shop 판매를 시작할 준비가 되어 있나요?', '판매할 제품, 재고, 판매 가격이 정해져 있으면 “네”예요.'],
  },
};
const SHARED_COPY = {
  q4: ['판매 숫자를 정기적으로 확인하고 개선하고 있나요?', '매주 또는 매달 성과를 보고 무엇을 고칠지 정하고 있으면 “네”예요.'],
  q5: ['운영 담당자, 목표, 진행 방식이 정해져 있나요?', '누가 맡고, 어떤 목표를 향하고, 어떤 순서로 일하는지 정해져 있으면 “네”예요.'],
};
export const ANSWER_LABELS = {true: '네', false: '아니요'};

export function question(platformId, id) {
  const [text, hint] = COPY[platformId]?.[id] || SHARED_COPY[id] || [];
  if (!text) throw Error(`질문이 없습니다: ${platformId} ${id}`);
  return {id, text, hint};
}

// TODO(목표 매출·기간): 질문 흐름 앞뒤에 “목표 매출은? / 언제까지 성공하고 싶으세요?”를 넣을 자리.
//   견적을 먼저 보여준 뒤 필요할 때만 묻기로 해서 지금은 만들지 않았습니다.
// TODO(추천 문구): 견적 하단에 “~를 추가하면 시간을 줄일 수 있어요 (89.7%의 브랜드가 이 서비스를 선택했어요)”,
//   “평균 매출 $10,000의 회사는 한 달에 광고비 ○○, 시딩 ○건을 진행하고 있어요” 같은 추천을 붙일 자리.
//   추천할 옵션은 PACKAGE 시트에 패키지를 더 만들어야 하고, 퍼센트·평균 매출은 실제 통계가 있어야 하므로 값을 지어내지 않았습니다.
//   (q31 에서 “아니요”를 고른 경우 → '광고 전환용 랜딩페이지 제작' 패키지 추천이 후보)

export function hasLandingQuestion(platformId, platforms) { return platformId === 'AMZ' && platforms.includes('META'); }

// 답변을 처음부터 따라가며 “지금 물어야 할 질문”과 판정된 티어를 알려줍니다.
export function walk(platformId, answers = {}, platforms = []) {
  const asked = [];
  let id = 'q1', tier = null;
  while (id) {
    asked.push(id);
    const value = answers[id];
    if (typeof value !== 'boolean') return {asked, next: id, tier: null};
    if (id === 'q1') { if (value) id = 'q2'; else { tier = 'Beginner'; id = null; } }
    else if (id === 'q2') id = value ? 'q4' : 'q3';
    else if (id === 'q3') { if (!value) { tier = 'Beginner'; id = null; } else if (hasLandingQuestion(platformId, platforms)) id = 'q31'; else { tier = 'Starter'; id = null; } }
    else if (id === 'q31') { tier = 'Starter'; id = null; }
    else if (id === 'q4') { if (!value) { tier = 'Starter'; id = null; } else id = 'q5'; }
    else if (id === 'q5') { tier = value ? 'Master' : 'Pro'; id = null; }
  }
  return {asked, next: null, tier};
}

// ───────── 2. 상태 ─────────
export function newState() {
  return {phase: 'select', platforms: [], answers: {}, tiers: {}, sku: DEFAULTS.sku, months: DEFAULTS.months, customer: '', edits: {}};
}

export function diagnosis(state) {
  return Object.fromEntries(state.platforms.map(id => [id, walk(id, state.answers[id], state.platforms)]));
}
export function allDecided(state) {
  const result = diagnosis(state);
  return state.platforms.length > 0 && state.platforms.every(id => result[id].tier);
}
// 공통 항목(전략·콘텐츠·시딩 등)은 선택한 플랫폼 중 가장 높은 티어를 따릅니다.
export function commonTier(state) {
  const tiers = Object.values(diagnosis(state)).map(d => d.tier).filter(Boolean);
  return tiers.length ? tiers.sort((a, b) => rank(b) - rank(a))[0] : null;
}

// 답변 정리: 길(경로) 위에 있는 답변만 남기고, 티어가 바뀐 곳의 수정 내역은 지웁니다.
function settle(state) {
  const platforms = PLATFORMS.map(p => p.id).filter(id => state.platforms.includes(id));
  const answers = {};
  for (const id of platforms) {
    const path = walk(id, state.answers[id], platforms).asked;
    answers[id] = Object.fromEntries(path.filter(q => typeof state.answers[id]?.[q] === 'boolean').map(q => [q, state.answers[id][q]]));
  }
  const next = {...state, platforms, answers};
  const result = diagnosis(next);
  const tiers = Object.fromEntries(platforms.filter(id => result[id].tier).map(id => [id, result[id].tier]));
  const common = commonTier(next);
  if (common) tiers.COMMON = common;
  const edits = {};
  for (const [owner, value] of Object.entries(state.edits || {})) if (tiers[owner] && tiers[owner] === state.tiers?.[owner]) edits[owner] = value;
  return {...next, tiers, edits};
}

export function togglePlatform(state, id) {
  if (!platformById(id)) return state;
  const platforms = state.platforms.includes(id) ? state.platforms.filter(p => p !== id) : [...state.platforms, id];
  const answers = {...state.answers}; if (!platforms.includes(id)) delete answers[id];
  const next = settle({...state, platforms, answers});
  return platforms.length ? next : {...next, phase: 'select'};
}
// 이전 답변을 바꾸면 그 뒤에 따라오던 답변은 자동으로 지워지고, 새 길로 다시 진단합니다.
export function setAnswer(state, platformId, questionId, value) {
  if (!state.platforms.includes(platformId) || typeof value !== 'boolean') return state;
  const answers = {...state.answers, [platformId]: {...state.answers[platformId], [questionId]: value}};
  return settle({...state, answers});
}
export function clampInt(value, {min, max}) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}
export const setSku = (state, value) => ({...state, sku: clampInt(value, LIMITS.sku)});
export const setMonths = (state, value) => ({...state, months: clampInt(value, LIMITS.months)});

function editsOf(state, owner) { return {removed: [], added: [], qty: {}, ...(state.edits?.[owner] || {})}; }
function withEdits(state, owner, change) {
  const current = editsOf(state, owner);
  return {...state, edits: {...state.edits, [owner]: {...current, ...change(current)}}};
}
export const removeLine = (state, owner, itemId) => withEdits(state, owner, e => ({removed: [...new Set([...e.removed, itemId])], added: e.added.filter(id => id !== itemId)}));
export const restoreLine = (state, owner, itemId) => withEdits(state, owner, e => ({removed: e.removed.filter(id => id !== itemId)}));
export const addLine = (state, owner, itemId) => withEdits(state, owner, e => ({added: [...new Set([...e.added, itemId])], removed: e.removed.filter(id => id !== itemId)}));
export const setQuantity = (state, owner, itemId, value) => withEdits(state, owner, e => ({qty: {...e.qty, [itemId]: Number(value)}}));
export const resetQuantity = (state, owner, itemId) => withEdits(state, owner, e => { const qty = {...e.qty}; delete qty[itemId]; return {qty}; });

// ───────── 3. 견적 계산 ─────────
// SKU 숫자를 따라 움직이는 항목. TODO: SERVICE 시트에 'SKU 연동(0/1)' 열을 두면 이 패턴 대신 시트 값을 쓰면 됩니다.
const SKU_LINKED = /SKU|ThumbNail\s*디자인|A\+\s*Contents\s*디자인/i;
const numberOrNull = value => { const n = Number(String(value ?? '').replace(/[,\s]/g, '')); return String(value ?? '').trim() !== '' && Number.isFinite(n) && n > 0 ? n : null; };

export function quantityRule(item, state) {
  const minimum = numberOrNull(item.minimum);
  const base = {billing: item.billing, unit: '', min: 1, step: 1};
  if (item.billing === 'MONTHLY' || item.billing === 'PERFORMANCE') {
    // 월 항목은 “계약 개월수”를 따릅니다. 최소 단위가 적힌 월 항목(예: 30)은 월 최소 제공량 안내로만 쓰고 개월수와는 섞지 않습니다.
    return {...base, unit: '개월', defaultQty: state.months, monthlyMinimum: item.billing === 'MONTHLY' && minimum > 1 ? minimum : null};
  }
  if (item.billing === 'PER_UNIT') {
    const unit = minimum || 1;
    if (SKU_LINKED.test(`${item.title} ${item.description}`)) return {...base, unit: 'SKU', min: unit, step: unit, defaultQty: Math.max(unit, Math.ceil(state.sku / unit) * unit), skuLinked: true};
    return {...base, unit: '단위', min: unit, step: unit, defaultQty: unit};
  }
  if (item.billing === 'ONE_TIME') { const unit = minimum || 1; return {...base, unit: '회', min: unit, step: unit, defaultQty: unit}; }
  return {...base, defaultQty: 1};
}
export function snapQuantity(rule, value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return rule.defaultQty;
  return Math.min(9999, Math.max(rule.min, Math.round(n / rule.step) * rule.step));
}

export function settlementText(unitPrice, priceText) {
  if (typeof unitPrice === 'number') return null;
  const text = String(priceText || '');
  if (!text) return '단가 입력';
  if (/실비|%|별도/.test(text)) return '별도 정산';
  if (/포함|해당 티어/.test(text)) return '포함';
  return '단가 확정';
}
export const krw = value => `₩${Math.round(value).toLocaleString('en-US')}`;

function makeLine(catalog, state, item, {pricing, tierQty, owner, ownerTier, edits, added}) {
  const unitPrice = typeof pricing.netPrice === 'number' ? pricing.netPrice : null;
  const priceText = unitPrice === null ? (pricing.priceText || item.priceText || '') : '';
  const rule = quantityRule(item, state);
  const locked = !isEditableTier(ownerTier);
  const override = locked ? undefined : edits.qty?.[item.id];
  const defaultQty = rule.defaultQty * (tierQty > 1 ? tierQty : 1);
  const qty = override === undefined ? defaultQty : snapQuantity(rule, override);
  const amount = unitPrice === null ? settlementText(unitPrice, priceText) : qty > 0 ? qty * unitPrice : '수량 입력';
  return {
    itemId: item.id, type: item.type, title: item.title, owner, ownerTier, added: !!added, locked,
    category: categoryCode(item.category), categoryLabel: categoryLabel(item.category),
    billing: item.billing, billingLabel: BILLING_LABELS[item.billing] || '',
    unitPrice, priceText, listPrice: pricing.price ?? item.price ?? null, discount: pricing.discount || 0,
    qty, defaultQty, overridden: override !== undefined && qty !== defaultQty,
    unit: rule.unit, min: rule.min, step: rule.step, skuLinked: !!rule.skuLinked, monthlyMinimum: rule.monthlyMinimum ?? null,
    amount,
  };
}

function tierIndex(catalog, name) { return catalog.tiers.findIndex(t => t.name.trim().toLowerCase() === name.toLowerCase()); }

function assignedItems(catalog, tierName) {
  const index = tierIndex(catalog, tierName);
  if (index < 0) return [];
  const items = new Map([...catalog.packages, ...catalog.services].map(i => [i.id, i]));
  return catalog.assignments.flatMap(a => (a.quantities[index] && items.has(a.itemId) ? [{item: items.get(a.itemId), tierQty: a.quantities[index], pricing: a}] : []));
}

// 이 채널·단계에 담긴 서비스 수.
// Beginner·Starter 에 Meta / Shopify / TikTok 서비스가 없는 것은 정상입니다(아마존을 이미 팔면서 다른 채널로 넓히려는 고객은
// 전체 견적을 보거나 이후 패키지로 더함). 0 이면 화면이 “전체 견적 보기”를 안내합니다.
// TODO(패키지): 채널 확장용 패키지가 생기면 여기서 추천 패키지를 함께 돌려주세요.
export function platformServiceCount(catalog, platformId, tier) {
  const platform = platformById(platformId);
  return assignedItems(catalog, tier).filter(({item}) => platform.categories.includes(categoryCode(item.category))).length;
}

function ownersOf(state) {
  const result = diagnosis(state);
  const owners = state.platforms.filter(id => result[id].tier).map(id => ({id, tier: result[id].tier, categories: platformById(id).categories, label: platformById(id).label}));
  const common = commonTier(state);
  if (common) owners.push({id: 'COMMON', tier: common, categories: COMMON_CATEGORIES, label: '공통'});
  return owners;
}

export function buildQuote(catalog, state) {
  const owners = ownersOf(state);
  const allItems = new Map([...catalog.packages, ...catalog.services].map(i => [i.id, i]));
  const lines = [], removed = [], empty = [];
  for (const owner of owners) {
    const edits = isEditableTier(owner.tier) ? editsOf(state, owner.id) : editsOf({}, owner.id);
    const base = assignedItems(catalog, owner.tier).filter(({item}) => owner.categories.includes(categoryCode(item.category)));
    if (!base.length && owner.id !== 'COMMON') empty.push({owner: owner.id, label: owner.label, tier: owner.tier});
    for (const entry of base) {
      if (edits.removed.includes(entry.item.id)) { removed.push({owner: owner.id, itemId: entry.item.id, title: entry.item.title}); continue; }
      lines.push(makeLine(catalog, state, entry.item, {...entry, owner: owner.id, ownerTier: owner.tier, edits}));
    }
    for (const id of edits.added) {
      const item = allItems.get(id);
      if (!item || lines.some(l => l.itemId === id) || !owner.categories.includes(categoryCode(item.category))) continue;
      lines.push(makeLine(catalog, state, item, {pricing: item, tierQty: 1, owner: owner.id, ownerTier: owner.tier, edits, added: true}));
    }
  }
  lines.sort((a, b) => GROUP_ORDER.indexOf(a.category) - GROUP_ORDER.indexOf(b.category));
  const sections = [
    {title: '글로벌 마케팅', categories: GROUP_ORDER.filter(c => !SHOPIFY_SECTION.includes(c))},
    {title: '자사 웹사이트 (Shopify)', categories: SHOPIFY_SECTION},
  ].map(section => ({
    title: section.title,
    groups: section.categories.map(category => {
      const groupLines = lines.filter(l => l.category === category);
      return {category, label: CATEGORY_LABELS[category], lines: groupLines, subtotal: groupLines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0)};
    }).filter(group => group.lines.length),
  })).filter(section => section.groups.length);
  const supply = lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0);
  const vat = Math.round(supply * VAT_RATE);
  const tiers = Object.fromEntries(owners.map(o => [o.id, o.tier]));
  const platformSummary = state.platforms.filter(id => tiers[id]).map(id => `${platformById(id).label} ${tiers[id]}`);
  return {
    title: platformSummary.length ? `맞춤 견적 (${platformSummary.join(' · ')})` : '맞춤 견적',
    sku: state.sku, months: state.months, customer: state.customer || '',
    tiers, sections, lines, removed, empty,
    totals: {supply, vat, total: supply + vat, vatRate: VAT_RATE, hasSettlement: lines.some(l => typeof l.amount === 'string' && l.amount !== '-')},
  };
}

// Pro·Master 에서 “항목 추가”로 고를 수 있는 항목 (선택한 플랫폼 + 공통 분류, 아직 견적에 없는 것).
export function addableItems(catalog, state, quote = buildQuote(catalog, state)) {
  const inQuote = new Set(quote.lines.map(l => l.itemId));
  const editableOwners = Object.entries(quote.tiers).filter(([, tier]) => isEditableTier(tier)).map(([id]) => id);
  const result = [];
  for (const item of [...catalog.packages, ...catalog.services]) {
    const owner = ownerOfCategory(item.category);
    if (!editableOwners.includes(owner) || inQuote.has(item.id)) continue;
    result.push({owner, itemId: item.id, type: item.type, title: item.title, category: categoryCode(item.category), categoryLabel: categoryLabel(item.category), billingLabel: BILLING_LABELS[item.billing] || '', price: typeof item.netPrice === 'number' ? item.netPrice : null, priceText: item.priceText || ''});
  }
  return result.sort((a, b) => GROUP_ORDER.indexOf(a.category) - GROUP_ORDER.indexOf(b.category) || (a.type === b.type ? 0 : a.type === 'PACKAGE' ? -1 : 1));
}

export function quoteFileName(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `정글메이커 맞춤 견적 ${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.xlsx`;
}
