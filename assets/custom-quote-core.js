// 맞춤 견적 — 질문 → 플랫폼별 티어 판정 → 견적 계산. 화면(DOM)과 무관한 순수 로직입니다.
// 목업 단계: 실제 개발 시 이 파일의 규칙(질문 흐름, 티어 판정, 수량 계산)만 서버/앱으로 옮기면 됩니다.
import {BILLING_LABELS, CATEGORY_LABELS, categoryCode, tierText, isSkuLinked} from './catalog.js';
export {CATEGORY_LABELS, categoryCode}; // 분류 코드 ↔ 한글 이름 규칙은 catalog.js 에 있어요 (견적 안내 페이지와 공유)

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
// 계약 기간은 6개월 단위(6·12·18…)로만 움직여요. 월 정액·성과 수수료 줄의 개월수도 같은 단위예요.
export const LIMITS = {sku: {min: 1, max: 999}, months: {min: 6, max: 36, step: 6}};
export const DEFAULTS = {sku: 3, months: 6};

// 견적 계산에서는 모르는 분류를 '기타'로 묶어요 (catalog.js 의 categoryCode 기본값).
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
  return {phase: 'select', platforms: [], answers: {}, upgrades: {}, tiers: {}, sku: DEFAULTS.sku, months: DEFAULTS.months, customer: '', edits: {}};
}

export function diagnosis(state) {
  return Object.fromEntries(state.platforms.map(id => [id, walk(id, state.answers[id], state.platforms)]));
}
export function allDecided(state) {
  const result = diagnosis(state);
  return state.platforms.length > 0 && state.platforms.every(id => result[id].tier);
}
// 견적에 쓰이는 단계 = 진단된 단계. 다만 '다음 단계 보기'에서 올려 본 채널은 그 단계를 따릅니다 (진단보다 높을 때만).
export function effectiveTier(state, platformId) {
  if (state.previewTiers?.[platformId]) return state.previewTiers[platformId]; // '모든 단계 비교'에서 미리 계산할 때만 쓰는 임시 값 (저장되지 않아요)
  const diagnosed = walk(platformId, state.answers[platformId], state.platforms).tier;
  const upgraded = state.upgrades?.[platformId];
  return diagnosed && upgraded && rank(upgraded) > rank(diagnosed) ? upgraded : diagnosed;
}
function effectiveTiers(state) {
  return Object.fromEntries(state.platforms.map(id => [id, effectiveTier(state, id)]).filter(([, tier]) => tier));
}
// 공통 항목(전략·콘텐츠·시딩 등)은 선택한 플랫폼 중 가장 높은 티어를 따릅니다.
export function commonTier(state) {
  const tiers = Object.values(effectiveTiers(state));
  return tiers.length ? tiers.sort((a, b) => rank(b) - rank(a))[0] : null;
}
export const nextTierOf = tier => { const i = rank(tier); return i >= 0 && i < TIER_ORDER.length - 1 ? TIER_ORDER[i + 1] : null; };

// 진단 답변을 기준으로 다음 단계의 준비 사항을 안내합니다. 미리보기 단계는 실제 진단 결과를 바꾸지 않습니다.
export function nextTierActions(state, platformId) {
  if (!state.platforms.includes(platformId)) return null;
  const answers = state.answers[platformId] || {};
  const current = walk(platformId, answers, state.platforms).tier;
  const next = nextTierOf(current);
  if (!current) return null;
  if (!next) return {current, next: null, steps: []};
  const ids = next === 'Starter'
    ? ['q1', ...(answers.q2 === true ? [] : ['q3'])]
    : next === 'Pro' ? ['q1', 'q2', 'q4'] : ['q1', 'q2', 'q4', 'q5'];
  const steps = ids.filter(id => answers[id] !== true).map(id => question(platformId, id));
  return {current, next, steps};
}

// 답변 정리: 경로 위의 답변만 남깁니다. 재진단은 수정 내역을 지우고, 단계 변경은 추가·수량 선택을 유지합니다.
function settle(state, {preserveSelections = false} = {}) {
  const platforms = PLATFORMS.map(p => p.id).filter(id => state.platforms.includes(id));
  const answers = {};
  for (const id of platforms) {
    const path = walk(id, state.answers[id], platforms).asked;
    answers[id] = Object.fromEntries(path.filter(q => typeof state.answers[id]?.[q] === 'boolean').map(q => [q, state.answers[id][q]]));
  }
  const result = Object.fromEntries(platforms.map(id => [id, walk(id, answers[id], platforms)]));
  // 올려 본 단계는 진단 단계보다 높을 때만 남겨요. (답을 바꾸면 setAnswer 에서 이미 지워요)
  const upgrades = {};
  for (const id of platforms) { const up = state.upgrades?.[id]; if (up && result[id].tier && rank(up) > rank(result[id].tier)) upgrades[id] = up; }
  const next = {...state, platforms, answers, upgrades};
  const tiers = effectiveTiers(next);
  const common = commonTier(next);
  if (common) tiers.COMMON = common;
  const edits = {};
  for (const [owner, value] of Object.entries(state.edits || {})) {
    // 단계가 그대로면 모든 수정 내역을 유지해요. 'EXTRA'(다른 채널 서비스 더 담기)는 Pro·Master 채널이 하나라도 있으면 유지.
    if (owner === 'EXTRA' ? Object.values(tiers).some(isEditableTier) : tiers[owner] && tiers[owner] === state.tiers?.[owner]) edits[owner] = value;
    else if (preserveSelections && tiers[owner] && isEditableTier(tiers[owner])) {
      // 다음 단계에서는 새 기본 구성을 쓰되, 직접 담은 서비스와 지정한 수량은 유지해요.
      // 수량은 기본 서비스에도 지정할 수 있으므로 added 항목으로 제한하지 않습니다.
      edits[owner] = {added: [...(value.added || [])], removed: [], qty: {...value.qty}};
    }
  }
  return {...next, tiers, edits};
}

// '다음 단계 보기'에서 채널의 단계를 한 칸 올려 견적을 봅니다. 진단 답변은 그대로이고, 올린 단계만 따로 기억해요.
export function setUpgrade(state, platformId, tier) {
  if (!state.platforms.includes(platformId) || !TIER_ORDER.includes(tier)) return state;
  const diagnosed = walk(platformId, state.answers[platformId], state.platforms).tier;
  if (!diagnosed || !isEditableTier(diagnosed)) return state;
  if (rank(tier) <= rank(diagnosed)) return clearUpgrade(state, platformId);
  return settle({...state, upgrades: {...state.upgrades, [platformId]: tier}}, {preserveSelections: true});
}
export function clearUpgrade(state, platformId) {
  const upgrades = {...state.upgrades}; delete upgrades[platformId];
  return settle({...state, upgrades}, {preserveSelections: true});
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
  const upgrades = {...state.upgrades}; delete upgrades[platformId]; // 답을 바꾸면 다시 진단하는 것이니 '올려 본 단계'는 풀려요
  return settle({...state, answers, upgrades});
}
export function clampInt(value, {min, max}) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}
export const setSku = (state, value) => ({...state, sku: clampInt(value, LIMITS.sku)});
export function snapMonths(value) {
  const {min, max, step} = LIMITS.months, n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n / step) * step)) : min;
}
export const setMonths = (state, value) => ({...state, months: snapMonths(value)});

function editsOf(state, owner) { return {removed: [], added: [], qty: {}, ...(state.edits?.[owner] || {})}; }
function withEdits(state, owner, change) {
  const current = editsOf(state, owner);
  return {...state, edits: {...state.edits, [owner]: {...current, ...change(current)}}};
}
// owner 'EXTRA' = 고른 채널의 기본 구성에 없는 서비스를 따로 더 담은 곳 (다른 채널 서비스 포함). 빼면 그냥 사라져요.
export const removeLine = (state, owner, itemId) => {
  const edits = Object.fromEntries(Object.entries(state.edits || {}).map(([key, value]) => {
    if (!value.added?.includes(itemId)) return [key, value];
    const qty = {...value.qty}; delete qty[itemId];
    return [key, {...value, added: value.added.filter(id => id !== itemId), qty}];
  }));
  return withEdits({...state, edits}, owner, e => owner === 'EXTRA' ? {} : {removed: [...new Set([...e.removed, itemId])]});
};
export const restoreLine = (state, owner, itemId) => withEdits(state, owner, e => ({removed: e.removed.filter(id => id !== itemId)}));
export const addLine = (state, owner, itemId) => withEdits(state, owner, e => ({added: [...new Set([...e.added, itemId])], removed: e.removed.filter(id => id !== itemId)}));
const addedOwner = (state, id) => Object.entries(state.edits || {}).find(([, edit]) => edit.added?.includes(id))?.[0];
export const setQuantity = (state, owner, itemId, value) => withEdits(state, addedOwner(state, itemId) || owner, e => ({qty: {...e.qty, [itemId]: Number(value)}}));
export const resetQuantity = (state, owner, itemId) => withEdits(state, addedOwner(state, itemId) || owner, e => { const qty = {...e.qty}; delete qty[itemId]; return {qty}; });

// ───────── 3. 견적 계산 ─────────
// SKU 숫자를 따라 움직이는 항목. TODO: SERVICE 시트에 'SKU 연동(0/1)' 열을 두면 이 패턴 대신 시트 값을 쓰면 됩니다.
// 최소 단위: "20", "20건", "20 개" 처럼 숫자로 시작하는 글자예요. 숫자는 수량이 한 번에 움직이는 크기(20 → 40 → 60), 뒤 글자는 단위 이름이에요.
export function parseMinimum(value) {
  const match = String(value ?? '').normalize('NFKC').trim().match(/^(\d[\d,]*)\s*([^\d\s.].*)?$/);
  if (!match) return null;
  const n = Number(match[1].replace(/,/g, ''));
  return Number.isInteger(n) && n > 0 ? {value: n, label: (match[2] || '').trim()} : null;
}

export function quantityRule(item, state) {
  const parsed = parseMinimum(item.minimum);
  const minimum = parsed?.value ?? null;
  const base = {billing: item.billing, unit: '', min: 1, step: 1};
  if (item.billing === 'MONTHLY' || item.billing === 'PERFORMANCE') {
    // 월 항목은 “계약 개월수”를 따릅니다. 최소 단위가 적힌 월 항목(예: 30)은 월 최소 제공량 안내로만 쓰고 개월수와는 섞지 않습니다.
    return {...base, unit: '개월', min: LIMITS.months.step, step: LIMITS.months.step, defaultQty: state.months, monthlyMinimum: item.billing === 'MONTHLY' && minimum > 1 ? minimum : null};
  }
  if (item.billing === 'PER_UNIT') {
    const unit = minimum || 1;
    if (isSkuLinked(item)) return {...base, unit: 'SKU', min: unit, step: unit, defaultQty: Math.max(unit, Math.ceil(state.sku / unit) * unit), skuLinked: true};
    return {...base, unit: parsed?.label || '단위', min: unit, step: unit, defaultQty: unit};
  }
  if (item.billing === 'ONE_TIME') { const unit = minimum || 1; return {...base, unit: parsed?.label || '회', min: unit, step: unit, defaultQty: unit}; }
  return {...base, defaultQty: 1};
}
// 티어가 제안하는 개수 (TIER 칸의 숫자). 1 이하 = 기본 수량(최소 단위), 2 이상 = 그 개수 (최소 단위 칸에 맞춰요, 최소 단위보다 작으면 최소 단위).
// 개월수(월 정액·성과 수수료)와 SKU 연동 항목은 개수가 아니라 계약 기간·SKU 수를 따라요.
export function offeredQuantity(rule, item, tierQty) {
  if (!(tierQty > 1) || rule.skuLinked || item.billing === 'MONTHLY' || item.billing === 'PERFORMANCE') return rule.defaultQty;
  return snapQuantity(rule, tierQty);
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

// 수량·기간 할인 (시트 DISCOUNT 탭). 한 서비스에 구간이 여러 개일 수 있고, 수량이 닿은 가장 높은 구간 하나만 적용해요 (겹쳐 빼지 않아요).
// 할인율은 그 줄 전체 수량에 적용돼요. 월 항목은 계약 개월수, 단위당 항목은 수량이 기준이에요.
const volumeIndex = new WeakMap();
export function volumeRulesFor(catalog, itemId) {
  if (!catalog?.volumeRules?.length) return [];
  if (!volumeIndex.has(catalog)) {
    const index = new Map();
    for (const rule of catalog.volumeRules) index.set(rule.code, [...(index.get(rule.code) || []), rule]);
    for (const list of index.values()) list.sort((a, b) => a.from - b.from);
    volumeIndex.set(catalog, index);
  }
  return volumeIndex.get(catalog).get(itemId) || [];
}
export function volumeFor(catalog, itemId, qty) {
  let hit = null, next = null;
  for (const rule of volumeRulesFor(catalog, itemId)) { if (qty >= rule.from) hit = rule; else if (!next) next = rule; }
  return {hit, next};
}

// “이만큼 더 담으면 다음 할인 구간이에요” 안내. 늘릴 수 있는 줄(고정 아님)·금액이 정해진 줄에만 만들어요.
// target = 다음 구간에 닿는 가장 작은 수량(최소 단위 칸에 맞춰요), saving = 그 수량에서 수량 할인으로 빠지는 총 금액(줄 전체 수량 기준).
export function volumeNudge(rule, netUnit, qty, next) {
  if (!next || !netUnit || !(qty > 0)) return null;
  const target = Math.max(rule.min, Math.ceil(next.from / rule.step) * rule.step);
  if (target > 9999 || target <= qty) return null;
  const saving = (netUnit - Math.round(netUnit * (100 - next.rate) / 100)) * target;
  return saving > 0 ? {add: target - qty, target, rate: next.rate, saving} : null;
}

function packageIncludes(catalog, item) {
  return (item.components || []).flatMap(k => { const service = catalog.services.find(s => s.id === k.serviceId); return service ? [{title: service.title, quantity: k.quantity}] : []; });
}

function makeLine(catalog, state, item, {pricing, tierQty, owner, ownerTier, edits, added}) {
  const netUnit = typeof pricing.netPrice === 'number' ? pricing.netPrice : null; // 혜택 할인 뒤 단가
  const priceText = netUnit === null ? (pricing.priceText || item.priceText || '') : '';
  const rule = quantityRule(item, state);
  const locked = !isEditableTier(ownerTier);
  const override = locked ? undefined : edits.qty?.[item.id];
  const defaultQty = offeredQuantity(rule, item, tierQty);
  const qty = override === undefined ? defaultQty : snapQuantity(rule, override);
  // 혜택으로 이미 0원이 된 항목은 더 깎을 금액이 없으니 수량 할인 배지·안내도 붙이지 않아요.
  const {hit, next} = !netUnit ? {hit: null, next: null} : volumeFor(catalog, item.id, qty);
  // 수량 할인은 단가에 먼저 녹여서(원 단위 반올림) 엑셀의 “수량 × 단가 = 금액”이 그대로 맞아요.
  const unitPrice = netUnit === null ? null : hit ? Math.round(netUnit * (100 - hit.rate) / 100) : netUnit;
  const amount = unitPrice === null ? settlementText(unitPrice, priceText) : qty > 0 ? qty * unitPrice : '수량 입력';
  const numeric = typeof amount === 'number';
  const benefitAmount = numeric ? (pricing.discount || 0) * qty : 0;
  const volumeAmount = numeric ? (unitPrice - netUnit) * qty : 0;
  return {
    itemId: item.id, type: item.type, title: item.title, owner, ownerTier, added: !!added, locked,
    category: categoryCode(item.category), categoryLabel: categoryLabel(item.category),
    billing: item.billing, billingLabel: BILLING_LABELS[item.billing] || '',
    unitPrice, priceText, listPrice: pricing.price ?? item.price ?? null, discount: pricing.discount || 0,
    qty, defaultQty, overridden: override !== undefined && qty !== defaultQty,
    unit: rule.unit, min: rule.min, step: rule.step, skuLinked: !!rule.skuLinked, monthlyMinimum: rule.monthlyMinimum ?? null,
    amount,
    // 패키지에 들어 있는 서비스 (시트 PACKAGE 탭의 구성). 이름×수량으로 견적 세부내용 창에 보여 줘요.
    includes: item.type === 'PACKAGE' ? packageIncludes(catalog, item) : [],
    // 견적 세부내용: 정가 → 혜택 할인 → 수량 할인 → 적용 금액 (정가 = 적용 금액 − 두 할인)
    benefitAmount, volumeAmount, listAmount: numeric ? amount - benefitAmount - volumeAmount : null,
    volumeRate: hit?.rate ?? 0, volumeFrom: hit?.from ?? null, volumeNote: hit?.note ?? '',
    volumeNext: next ? {from: next.from, rate: next.rate, note: next.note || ''} : null,
    volumeNudge: numeric && !locked ? volumeNudge(rule, netUnit, qty, next) : null,
    volumeTop: numeric && !!hit && !next, // 가장 높은 수량 할인 구간에 닿았어요 (왕관 안내)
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
  const tiers = effectiveTiers(state);
  const owners = state.platforms.filter(id => tiers[id]).map(id => ({id, tier: tiers[id], categories: platformById(id).categories, label: platformById(id).label}));
  const common = commonTier(state);
  if (common) owners.push({id: 'COMMON', tier: common, categories: COMMON_CATEGORIES, label: '공통'});
  return owners;
}

export function buildQuote(catalog, state) {
  const owners = ownersOf(state);
  const allItems = new Map([...catalog.packages, ...catalog.services].map(i => [i.id, i]));
  const lines = [], removed = [], empty = [];
  // 직접 추가한 항목이 새 티어의 기본 구성과 겹치면 한 줄만 표시하고, 직접 정한 수량을 유지해요.
  const addedQty = {};
  for (const edit of Object.values(state.edits || {})) {
    for (const id of edit.added || []) if (Object.hasOwn(edit.qty || {}, id)) addedQty[id] = edit.qty[id];
  }
  for (const owner of owners) {
    const edits = isEditableTier(owner.tier) ? editsOf(state, owner.id) : editsOf({}, owner.id);
    const base = assignedItems(catalog, owner.tier).filter(({item}) => owner.categories.includes(categoryCode(item.category)));
    if (!base.length && owner.id !== 'COMMON') empty.push({owner: owner.id, label: owner.label, tier: owner.tier});
    for (const entry of base) {
      if (edits.removed.includes(entry.item.id)) { removed.push({owner: owner.id, itemId: entry.item.id, title: entry.item.title}); continue; }
      const baseEdits = Object.hasOwn(addedQty, entry.item.id) ? {...edits, qty: {...edits.qty, [entry.item.id]: addedQty[entry.item.id]}} : edits;
      lines.push(makeLine(catalog, state, entry.item, {...entry, owner: owner.id, ownerTier: owner.tier, edits: baseEdits}));
    }
    for (const id of edits.added) {
      const item = allItems.get(id);
      if (!item || lines.some(l => l.itemId === id) || !owner.categories.includes(categoryCode(item.category))) continue;
      lines.push(makeLine(catalog, state, item, {pricing: item, tierQty: 1, owner: owner.id, ownerTier: owner.tier, edits, added: true}));
    }
  }
  // 기본 구성 밖에서 따로 더 담은 서비스 (Pro·Master 채널이 있을 때만). 다른 채널 서비스도 담을 수 있어요.
  const extraTier = owners.map(o => o.tier).filter(isEditableTier).sort((a, b) => rank(b) - rank(a))[0];
  if (extraTier) {
    const edits = editsOf(state, 'EXTRA');
    for (const id of edits.added) {
      const item = allItems.get(id);
      if (!item || lines.some(l => l.itemId === id)) continue;
      lines.push(makeLine(catalog, state, item, {pricing: item, tierQty: 1, owner: 'EXTRA', ownerTier: extraTier, edits, added: true}));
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
      const total = field => groupLines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l[field] : 0), 0);
      // subtotal = 할인이 적용된 소계, listSubtotal = 정가 소계 (견적 확인 화면은 정가, 견적 세부내용은 적용 금액)
      return {category, label: CATEGORY_LABELS[category], lines: groupLines, subtotal: total('amount'), listSubtotal: total('listAmount')};
    }).filter(group => group.lines.length),
  })).filter(section => section.groups.length);
  const supply = lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0);
  const sumOf = field => lines.reduce((sum, l) => sum + (l[field] || 0), 0);
  const discount = {list: sumOf('listAmount'), benefit: sumOf('benefitAmount'), volume: sumOf('volumeAmount'), lines: lines.filter(l => l.benefitAmount < 0 || l.volumeAmount < 0)};
  discount.total = discount.benefit + discount.volume;
  const vat = Math.round(supply * VAT_RATE);
  const tiers = Object.fromEntries(owners.map(o => [o.id, o.tier]));
  const diagnosed = Object.fromEntries(state.platforms.map(id => [id, walk(id, state.answers[id], state.platforms).tier]).filter(([, tier]) => tier));
  const platformSummary = state.platforms.filter(id => tiers[id]).map(id => `${platformById(id).label} ${tiers[id]}`);
  return {
    title: platformSummary.length ? `맞춤 견적 (${platformSummary.join(' · ')})` : '맞춤 견적',
    sku: state.sku, months: state.months, customer: state.customer || '',
    tiers, diagnosed, sections, lines, removed, empty, discount,
    totals: {supply, vat, total: supply + vat, vatRate: VAT_RATE, hasSettlement: lines.some(l => typeof l.amount === 'string' && l.amount !== '-')},
    // 할인 전(정가) 합계. 견적 요약 박스는 이 값을, 견적 세부내용 창은 totals(혜택 적용)를 보여 줘요.
    listTotals: {supply: discount.list, vat: Math.round(discount.list * VAT_RATE), total: discount.list + Math.round(discount.list * VAT_RATE)},
  };
}

// ───────── 4. 서비스 더 담기 (Pro·Master) ─────────
// Pro·Master 채널이 하나라도 있으면, 아직 견적에 없는 모든 서비스·패키지를 더 담을 수 있어요
// (낮은 단계 구성에 있던 것, 고르지 않은 다른 채널 것도 포함). Beginner·Starter 만 있는 견적은 구성이 고정이라 담을 수 없어요.
export const PICK_PLATFORMS = [['all', '전체'], ['AMZ', '아마존'], ['META', '메타'], ['SHP', '쇼피파이'], ['TT', '틱톡'], ['COMMON', '공통']];
export const PICK_SORTS = [['default', '기본 순서'], ['priceAsc', '가격 낮은 순'], ['priceDesc', '가격 높은 순']];

export function addableItems(catalog, state, quote = buildQuote(catalog, state)) {
  const editableOwners = Object.entries(quote.tiers).filter(([, tier]) => isEditableTier(tier)).map(([id]) => id);
  if (!editableOwners.length) return [];
  const inQuote = new Set(quote.lines.map(l => l.itemId));
  const packageTitles = new Map(); // 서비스 → 이미 견적에 담긴 패키지 이름 (패키지에 포함된 서비스는 따로 금액을 더하지 않아요)
  for (const line of quote.lines) {
    if (line.type !== 'PACKAGE') continue;
    const pkg = catalog.packages.find(p => p.id === line.itemId);
    for (const c of pkg?.components || []) packageTitles.set(c.serviceId, [...(packageTitles.get(c.serviceId) || []), pkg.title]);
  }
  return [...catalog.packages, ...catalog.services].filter(item => !inQuote.has(item.id)).map(item => {
    const platform = ownerOfCategory(item.category);
    return {
      // 그 채널이 Pro·Master 면 그 채널 구성에 더하고, 아니면(다른 채널·고정 단계) 'EXTRA' 로 따로 더해요.
      owner: editableOwners.includes(platform) ? platform : 'EXTRA', platform,
      itemId: item.id, code: item.code, type: item.type, title: item.title, description: item.description || '',
      category: categoryCode(item.category), categoryLabel: categoryLabel(item.category),
      billing: item.billing, billingLabel: BILLING_LABELS[item.billing] || '', minimum: item.minimum || '',
      price: typeof item.netPrice === 'number' ? item.netPrice : null, priceText: item.priceText || '',
      listPrice: typeof item.price === 'number' ? item.price : null, discount: item.discount || 0,
      inPackages: packageTitles.get(item.id) || [],
    };
  }).sort((a, b) => GROUP_ORDER.indexOf(a.category) - GROUP_ORDER.indexOf(b.category) || (a.type === b.type ? 0 : a.type === 'PACKAGE' ? -1 : 1));
}

const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase().trim();
const matchesQuery = (entry, needle) => !needle || normalize([entry.title, entry.description, entry.categoryLabel, entry.billingLabel, entry.code, entry.type === 'PACKAGE' ? '패키지' : '단일 서비스'].join(' ')).includes(needle);
// 검색어 + 채널 필터 + 정렬. 가격이 숫자가 아닌 항목(별도 협의 등)은 가격순에서 맨 뒤로 보내요.
export function filterAddable(list, {query = '', platform = 'all', sort = 'default'} = {}) {
  const needle = normalize(query);
  const rows = list.map((entry, index) => ({entry, index})).filter(({entry}) => (platform === 'all' || entry.platform === platform) && matchesQuery(entry, needle));
  const price = entry => (entry.price === null ? null : entry.price);
  if (sort === 'priceAsc' || sort === 'priceDesc') {
    const sign = sort === 'priceAsc' ? 1 : -1;
    rows.sort((a, b) => {
      const pa = price(a.entry), pb = price(b.entry);
      if (pa === null && pb === null) return a.index - b.index;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return (pa - pb) * sign || a.index - b.index;
    });
  }
  return rows.map(({entry}) => entry);
}
// 채널 필터 칩에 붙는 개수 (검색어는 반영, 채널 필터는 무시)
export function countByPlatform(list, query = '') {
  const needle = normalize(query), counts = {all: 0};
  for (const entry of list) if (matchesQuery(entry, needle)) { counts.all += 1; counts[entry.platform] = (counts[entry.platform] || 0) + 1; }
  return counts;
}

// ───────── 5. 모든 단계 비교 ─────────
// 채널마다 Beginner → Master 모든 단계를 같은 기준으로 견주어요 (실제 시트 값으로 계산, 지어낸 숫자 없음).
// 적용 가능한 다음 단계는 직접 담은 서비스와 지정한 수량을 유지한 실제 견적 금액으로 비교해요.
// 진단 결과보다 높은 단계만 견적에 적용할 수 있고, 낮은 단계는 참고용으로만 보여 줘요 (진단 답변과 어긋나기 때문).
export function tierComparison(catalog, state, current = buildQuote(catalog, state)) {
  const baseQuote = current;
  const ownLines = (quote, id) => quote.lines.filter(l => l.owner === id);
  const items = new Map([...catalog.packages, ...catalog.services].map(i => [i.id, i]));
  return state.platforms.filter(id => current.tiers[id]).map(id => {
    const now = current.tiers[id], diagnosed = current.diagnosed[id] || now;
    const nowLines = new Map(baseQuote.lines.map(l => [l.itemId, l]));
    const options = TIER_ORDER.map(tier => {
      const preview = rank(tier) > rank(diagnosed) && isEditableTier(diagnosed) ? setUpgrade(state, id, tier) : {...state, previewTiers: {...state.previewTiers, [id]: tier}};
      const quote = tier === now ? baseQuote : buildQuote(catalog, preview);
      const lines = ownLines(quote, id);
      // 더해지고 빠지는 서비스는 공통 항목(전략·콘텐츠·시딩 등)까지 합쳐 견적 전체 기준으로 비교해요.
      const added = quote.lines.filter(l => !nowLines.has(l.itemId)), dropped = [...nowLines.values()].filter(l => !quote.lines.some(m => m.itemId === l.itemId));
      const toRow = l => ({itemId: l.itemId, owner: l.owner, title: l.title, type: l.type, categoryLabel: l.categoryLabel, billingLabel: l.billingLabel, description: items.get(l.itemId)?.description || '', qty: l.qty, unit: l.unit, unitPrice: l.unitPrice, amount: l.amount, priceText: l.priceText});
      return {
        tier, isNow: tier === now, isDiagnosed: tier === diagnosed,
        canApply: isEditableTier(diagnosed) && rank(tier) > rank(diagnosed) && tier !== now, // 진단 결과보다 높은 단계만 적용 가능
        editable: isEditableTier(tier),
        count: lines.length, lines: lines.map(toRow),
        platformSupply: lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0),
        supply: quote.totals.supply, delta: quote.totals.supply - baseQuote.totals.supply,
        added: added.map(toRow), dropped: dropped.map(l => l.title),
        commonTier: quote.tiers.COMMON || null, commonChanged: quote.tiers.COMMON !== baseQuote.tiers.COMMON,
        copy: tierText(tier, catalog.tiers.find(t => t.name.trim().toLowerCase() === tier.toLowerCase())?.description),
      };
    });
    const hasEdits = [id, 'COMMON'].some(owner => { const e = state.edits?.[owner]; return e && (e.removed?.length || e.added?.length || Object.keys(e.qty || {}).length); });
    return {owner: id, label: platformById(id).label, now, diagnosed, options, hasEdits};
  });
}

export function quoteFileName(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `정글메이커 맞춤 견적 ${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.xlsx`;
}
