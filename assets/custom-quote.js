// 맞춤 견적 화면 (목업). 계산 규칙은 custom-quote-core.js, 엑셀 양식은 quote-sheet.js 에 있습니다.
// 화면은 Adobe Spectrum 규칙을 따릅니다 (스타일은 custom-quote.css 머리말 참고).
import {escapeHtml as h, tierLead, tierText as tierTextFor} from './catalog.js';
import {loadSnapshot, loadLiveCatalog} from './catalog-loader.js';
import * as core from './custom-quote-core.js';
import {buildQuoteXlsx, COMPANY, VALIDITY, quoteNotes} from './quote-sheet.js';
import {XLSX_MIME} from './xlsx.js';

const app = document.getElementById('cq-app');
const stepsEl = document.getElementById('cq-steps');
const statusEl = document.getElementById('data-status');
const liveEl = document.getElementById('cq-live');
const toastRegion = document.getElementById('toast');
let catalog = null, state = core.newState(), quoted = false, rendering = false, pendingFocus = null, focusKey = null, pickScroll = null, pickAnchor = null, notice = null;
// '서비스 더 담기' 화면 상태 (검색어·채널 필터·정렬·열림). 견적이 다시 그려져도 그대로 유지돼요.
const pick = {open: false, query: '', platform: 'all', sort: 'default', tab: null}; // tab: 'next'(다음 단계) · 'all' · 분류 코드(ST·SD…) · null(기본)

// 티어 안내 문구는 catalog.js 의 TIER_COPY (시트 [M]TIER 의 설명 칸이 채워지면 그 값을 우선 사용)
const tierText = name => tierTextFor(name, catalog?.tiers.find(t => t.name === name)?.description);
const won = value => core.krw(value);

// 문장에 쓰는 채널 이름 (은/는 구분용)
const SPOKEN = {AMZ: '아마존', META: '메타', SHP: '쇼피파이', TT: '틱톡'};
const hasBatchim = word => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code % 28 !== 0; };
const topicOf = id => `${core.PLATFORMS.find(p => p.id === id).label}${hasBatchim(SPOKEN[id] || '') ? '은' : '는'}`;
const labelOf = id => core.PLATFORMS.find(p => p.id === id).label;

// ───────── 아이콘 (단순한 선 아이콘, 장식용이라 스크린리더에서는 숨김) ─────────
const svg = (body, cls = '') => `<svg viewBox="0 0 16 16" ${cls ? `class="${cls}" ` : ''}aria-hidden="true" focusable="false">${body}</svg>`;
const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICON = {
  check: svg(`<path d="M3 8.5l3.2 3.2L13 4.8" ${stroke}/>`),
  plus: svg(`<path d="M8 3.5v9M3.5 8h9" ${stroke}/>`),
  chevron: svg(`<path d="M6 3l5 5-5 5" ${stroke}/>`, 's-chevron'),
  up: svg(`<path d="M3 10.5l5-5 5 5" ${stroke}/>`),
  down: svg(`<path d="M3 5.5l5 5 5-5" ${stroke}/>`),
  close: svg(`<path d="M3 3l10 10M13 3L3 13" ${stroke}/>`),
  arrowUp: svg(`<path d="M5 11L11 5M6 5h5v5" ${stroke}/>`),
  info: svg('<circle cx="8" cy="8" r="7.5" fill="currentColor"/><path d="M8 7.2v4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="4.7" r="1.05" fill="#fff"/>', 's-alert-icon'),
  checkCircle: svg('<circle cx="8" cy="8" r="7.5" fill="#fff"/><path d="M4.6 8.4l2.4 2.3 4.4-4.7" fill="none" stroke="#05834e" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>', 's-toast-icon'),
  alert: svg('<path d="M8 1.2l7.2 12.6H.8z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><path d="M8 6v3.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".95" fill="#fff"/>', 's-alert-icon'),
  search: svg(`<circle cx="7" cy="7" r="4.5" ${stroke}/><path d="M10.5 10.5L14 14" ${stroke}/>`),
  arrow: svg(`<path d="M2.5 8h11M9 3.5L13.5 8 9 12.5" ${stroke}/>`),
  lock: svg('<rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.2 7V5.3a2.8 2.8 0 015.6 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
};

function announce(text) { liveEl.textContent = ''; setTimeout(() => { liveEl.textContent = text; }, 30); }

// ───────── 토스트: 5초 이상 보이고, 마우스·키보드가 올라와 있으면 멈추고, 닫기 버튼이 있어요 ─────────
function showToast(message, positive = false) {
  const el = document.createElement('div');
  el.className = `s-toast${positive ? ' s-toast-positive' : ''}`;
  el.innerHTML = `${positive ? ICON.checkCircle : ''}<p>${h(message)}</p><button type="button" aria-label="알림 닫기">${ICON.close}</button>`;
  let timer;
  const close = () => { clearTimeout(timer); el.remove(); };
  const start = () => { clearTimeout(timer); timer = setTimeout(close, 6000); };
  const stop = () => clearTimeout(timer);
  el.addEventListener('mouseenter', stop); el.addEventListener('mouseleave', start);
  el.addEventListener('focusin', stop); el.addEventListener('focusout', start);
  el.querySelector('button').addEventListener('click', close);
  toastRegion.replaceChildren(el);
  start();
}

// ───────── 공통 조각 ─────────
const addedTag = '<small class="cq-added-tag">직접 추가</small>'; // 단계에 원래 들어 있지 않고 손님이 직접 담은 서비스
const badge = (text, variant = 'neutral') => `<span class="s-badge s-badge-${variant}">${h(text)}</span>`;
const alertBox = ({variant = 'info', title, text, actions = ''}) => `<div class="s-alert${variant === 'info' ? '' : ` s-alert-${variant}`}" role="note">${variant === 'info' ? ICON.info : ICON.alert}<div><p class="s-alert-title">${h(title)}</p>${text ? `<p class="s-alert-text">${h(text)}</p>` : ''}${actions ? `<div class="s-alert-actions">${actions}</div>` : ''}</div></div>`;
const fullQuoteLink = (secondary = true) => `<a class="s-button ${secondary ? 's-button-secondary' : 's-button-outline'} s-button-s" href="estimate.html">전체 견적 보기</a>`;

// Beginner·Starter 에 이 채널 서비스가 없는 것은 정상입니다. 전체 견적으로 안내해요.
// TODO(패키지): 채널 확장 패키지가 생기면 이 자리에서 “이 패키지를 더 담아 보세요”를 보여 주세요.
const noServicesAlert = (id, tier) => alertBox({title: `${tier} 단계에는 ${labelOf(id)} 서비스가 포함되지 않아요`, text: `${labelOf(id)} 서비스는 전체 견적에서 확인할 수 있어요.`, actions: fullQuoteLink()});

// SKU·계약 기간을 최소보다 줄이려 하면 그 칸 아래에 빨간 안내를 띄워요.
// 안내 글자 자리는 늘 비워 둬서, 글자가 나타나도 칸 높이가 바뀌지 않아요.
const MIN_WARN = {
  sku: {min: 'SKU는 3개부터 시작해요. 더 적게 필요하면 따로 연락 주세요.', fixed: 'Beginner·Starter는 SKU 3개로 진행해요. 더 필요하면 따로 연락 주세요.'},
  months: {min: '계약 기간은 6개월부터예요. 더 짧게 원하면 따로 연락 주세요.'},
};
// 안내는 한 줄 자리에 마지막으로 누른 것 하나만 보여 줘요 (칸 크기·위치는 그대로).
let lastWarn = '';
let skuFixed = false;
let lastTops = new Set(), freshTops = new Set(); // 최대 할인 줄 (방금 닿은 줄을 알아보려고)
function checkMin(input, delta = 0) {
  const top = input?.dataset.top;
  if (!top || !(top in MIN_WARN)) return;
  const next = Number(input.value || 0) + delta;
  const kind = next < Number(input.min) ? 'min' : top === 'sku' && skuFixed && next > core.LIMITS.sku.min ? 'fixed' : '';
  const text = kind === 'fixed' && !state.platforms.includes('AMZ') ? '지금 구성은 SKU 3개로 진행해요. 더 필요하면 따로 연락 주세요.' : kind ? MIN_WARN[top][kind] : '';
  if (text && text !== lastWarn) announce(text);
  lastWarn = text;
}
function numberField({id, key, value, min, max, step, unit, label, attrs = '', help = '', compact = false, hideLabel = false}) {
  const described = help ? ` aria-describedby="${id}-help"` : '';
  return `<div class="s-field">${hideLabel ? '' : `<label class="s-label" for="${id}">${h(label)}</label>`}<div class="s-numberfield${compact ? ' is-compact' : ''}"><input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" step="${step}" value="${value}" ${hideLabel ? `aria-label="${h(label)}" ` : ''}data-input ${attrs} data-key="${key}-input"${described}>${unit ? `<span class="s-suffix">${h(unit)}</span>` : ''}<span class="s-stepper"><button type="button" tabindex="-1" data-step="1" ${attrs} aria-label="${h(label)} 늘리기" data-key="${key}-plus">${ICON.up}</button><button type="button" tabindex="-1" data-step="-1" ${attrs} aria-label="${h(label)} 줄이기" data-key="${key}-minus">${ICON.down}</button></span></div>${help ? `<p class="s-help" id="${id}-help">${h(help)}</p>` : ''}</div>`;
}

// ───────── 단계 표시 (Steplist) ─────────
function renderSteps() {
  const ready = core.allDecided(state);
  const items = [['select', '채널 선택', true], ['pick', '구성 선택', state.platforms.length > 0], ['quote', '견적 확인', ready]];
  const current = items.findIndex(([id]) => id === state.phase);
  const words = {completed: '완료', current: '현재 단계', incomplete: '아직 안 한 단계'};
  stepsEl.innerHTML = items.map(([id, label, enabled], i) => {
    const status = i < current ? 'completed' : i === current ? 'current' : 'incomplete';
    const inner = `<span class="s-step-marker" aria-hidden="true">${status === 'completed' ? ICON.check : ''}</span><span>${i + 1}. ${h(label)}</span><span class="s-vh">(${words[status]})</span>`;
    const control = enabled && status !== 'current'
      ? `<button type="button" class="s-step-btn" data-go="${id}">${inner}</button>`
      : `<span class="s-step-static"${status === 'current' ? ' aria-current="step"' : ''}>${inner}</span>`;
    return `<li class="s-step is-${status}">${control}</li>`;
  }).join('');
}

// ───────── 1. 채널 선택 ─────────
// 채널은 보통 아마존 → 쇼피파이 → 메타 → 틱톡 순서로 키워요. 막지는 않고, 앞 채널이 빠지면 한 번 물어봐요.
const CH_ORDER = ['AMZ', 'SHP', 'META', 'TT'];
const orderedPlatforms = () => CH_ORDER.map(id => core.PLATFORMS.find(p => p.id === id)).filter(Boolean);
const selfRun = new Set();      // ‘네, 운영 중이에요’라고 답한 채널 (견적서에는 넣지 않아요)
// ── 앞 채널 확인 탭: 고른 채널보다 앞 순서인데 빠진 채널을 하나씩 물어봐요 (1/3 → 2/3 → 3/3) ──
const PRE_COPY = {
  AMZ: {q: '아마존을 운영 중이신가요?', tag: '가장 많이 사는 곳', why: '미국 소비자가 가장 많이 사는 곳이에요. 물류와 첫 판매를 아마존에서 먼저 해결하면, 다음 채널이 훨씬 빨리 자리 잡아요.'},
  SHP: {q: '쇼피파이 자사몰이 있으신가요?', tag: '브랜드를 설득하는 곳', why: '광고를 보고 온 고객을 설득하는 건 브랜드 자사몰이에요. 머무를 곳이 있어야 광고비가 매출이 돼요.'},
  META: {q: '메타 광고를 운영 중이신가요?', tag: '가볍게 시작하는 광고', why: '적은 콘텐츠로도 시작할 수 있는 외부 광고예요. 반응 좋은 콘텐츠를 먼저 찾아 두면, 틱톡에서 트래픽이 터질 때 놓치지 않아요.'},
};
const preDone = new Map();      // 채널 → 'self' | 'add' | 'skip'
let sheet = null, preSteps = [], planSeen = false; // sheet: 'pre' | 'plan' (선택 화면 위에 뜨는 탭)
function missingPrereq() {
  const chosen = state.platforms, last = Math.max(-1, ...chosen.map(id => CH_ORDER.indexOf(id)));
  return CH_ORDER.slice(0, last + 1).filter(id => !chosen.includes(id));
}
const preCurrent = () => preSteps.find(id => !preDone.has(id));
const sheetWrap = (label, body, cls = '') => `<div class="cq-pop" role="dialog" aria-modal="true" aria-labelledby="${label}"><div class="cq-pop-card${cls}" tabindex="-1" data-sheet>
  <button type="button" class="cq-pop-x" data-sheet-close data-key="sheet-x" aria-label="닫기">${ICON.close || '✕'}</button>${body}</div></div>`;
function preSheet() {
  const id = preCurrent(); if (!id) return '';
  const c = PRE_COPY[id], n = preSteps.indexOf(id) + 1;
  return sheetWrap('pre-h', `
    <p class="cq-pop-eyebrow">${preSteps.length > 1 ? `${n} / ${preSteps.length} · ` : ''}먼저 확인할게요</p>
    <span class="cq-pop-tag">${h(labelOf(id))} · ${h(c.tag)}</span>
    <h3 id="pre-h">${h(c.q)}</h3>
    <p class="cq-pop-sub">${h(c.why)}<br><strong>그래서 ${h(labelOf(id))}부터 운영하는 걸 추천해요.</strong></p>
    <div class="cq-pop-btns">
      <button type="button" class="cq-pop-btn is-dark" data-pre="${id}:self" data-key="pre-self">네, 운영 중이에요</button>
      <button type="button" class="cq-pop-btn" data-pre="${id}:add" data-key="pre-add">아니요, 같이 견적 받을게요</button>
      <button type="button" class="cq-pop-link" data-pre="${id}:skip" data-key="pre-skip">지금은 괜찮아요</button>
    </div>`);
}
// ── 제안 견적안 탭: 네 채널을 모두 고르면 Pro·Master 를 정글메이커 제안으로 보여 줘요 ──
// ── 정글메이커 제안 VS 직접 고르기 ──
// 아마존·쇼피파이·메타를 고르면 Pro, 틱톡까지 네 채널을 모두 고르면 Master 를 정글메이커 제안으로 보여 줘요.
const PLAN_BASE = ['AMZ', 'SHP', 'META'];
const planTier = () => (PLAN_BASE.every(id => state.platforms.includes(id)) ? (state.platforms.includes('TT') ? 'Master' : 'Pro') : null);
const wantsPlan = () => !planSeen && !!planTier();
// ⚠ 지금은 80%대 숫자를 무작위로 보여 줘요 (화면을 열 때마다 바뀌어요). 근거 있는 수치가 정해지면 여기만 바꾸면 돼요.
const PLAN_PCT = 80 + Math.floor(Math.random() * 10);
// 탭이 열리면 0%부터 숫자가 굴러 올라가요.
function rollSheetPct() {
  const el = sheetRoot?.querySelector('[data-roll-sheet]'); if (!el) return;
  const to = Number(el.dataset.rollSheet);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
  const start = performance.now(), dur = 1100;
  const tick = now => { if (!el.isConnected) return; const t = Math.min(1, (now - start) / dur), ease = 1 - Math.pow(1 - t, 3); el.textContent = Math.round(to * ease); if (t < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function planSheet() {
  const tier = planTier(), order = pickOrder(), names = order.map(labelOf).join(' · ');
  let st = state; for (const id of state.platforms) st = core.pickTier(st, id, tier);
  const n = core.buildQuote(catalog, st).lines.length;
  const head = label => `<div class="cq-vs-top"><span class="cq-vs-label">${label}</span></div>`;
  return sheetWrap('plan-h', `
    <div class="cq-vs-head"><p class="cq-pop-eyebrow">${h(names)}</p><h3 id="plan-h">어떻게 견적을 만들까요?</h3></div>
    <div class="cq-vs">
      <div class="cq-vs-card is-dark">
        ${head(`${tier} 티어를 추천드려요`)}
        <p class="cq-vs-big"><span data-roll-sheet="${PLAN_PCT}">0</span>%<span class="cq-vs-up" aria-hidden="true">${ICON.arrowUp}</span></p>
        <p class="cq-vs-note">같은 플랫폼을 통해서 물건을 파는 대표님들이 사용하고 있어요</p>
        <p class="cq-vs-title">${order.length}개 채널을 한 번에 운영해요</p>
        <p class="cq-vs-text">정글메이커가 고른 채널에 맞춰 ${tier} 구성으로 묶었어요. 서비스 ${n}개를 담아 바로 견적을 보여 드려요.</p>
        <div class="cq-vs-foot"><button type="button" class="cq-vs-btn" data-plan="${tier}" data-key="plan-${tier}">${tier}로 견적 보기 ${ICON.arrow}</button></div>
      </div>
      <div class="cq-vs-card is-light">
        ${head('직접 고르기')}
        <p class="cq-vs-big">${order.length}<small>단계</small></p>
        <p class="cq-vs-title">채널마다 원하는 구성을 골라요</p>
        <p class="cq-vs-text">${h(order.map(labelOf).join(' → '))} 순서로 카드에서 하나씩 고르면 견적이 만들어져요.</p>
        <div class="cq-vs-foot"><button type="button" class="cq-vs-btn" data-plan="self" data-key="plan-self">직접 고를게요 ${ICON.arrow}</button></div>
      </div>
    </div>`, ' is-vs');
}

function selectMarkup() {
  const chosen = state.platforms;
  return `<section class="s-panel cq-select" aria-labelledby="cq-h">
    <h2 class="s-heading" id="cq-h" tabindex="-1" data-heading>어떤 채널을 시작하거나 키우고 싶으세요?</h2>
    <p class="s-body">여러 개를 골라도 괜찮아요. 고른 채널마다 구성을 고르고, 견적에도 고른 채널만 담아요.</p>
    <fieldset class="s-fieldset"><legend class="s-vh">채널 (여러 개 선택 가능)</legend>
      <p class="cq-ch-order">보통 이 순서로 키워요</p>
      <div class="cq-ch-grid">${orderedPlatforms().map((p, i) => { const on = chosen.includes(p.id), logo = channelLogos[p.id]; return `<label class="cq-ch-card${on ? ' is-on' : ''}"><span class="cq-ch-no" aria-hidden="true">${i + 1}</span><input type="checkbox" class="s-input-hidden" data-platform="${p.id}" data-key="platform-${p.id}"${on ? ' checked' : ''}><span class="cq-ch-text"><strong class="cq-ch-name">${h(p.label)}</strong><span class="cq-ch-sub">${h(p.blurb)}</span></span><span class="cq-ch-cta" aria-hidden="true"><span class="cq-ch-dot">${on ? ICON.check : ICON.arrowUp}</span>${on ? '선택했어요' : '선택하기'}</span>${logo ? `<img class="cq-ch-logo" src="${h(logo)}" alt="" loading="lazy" decoding="async">` : ''}</label>`; }).join('')}</div>
    </fieldset>
    ${`<div class="s-actions"><button type="button" class="s-button s-button-accent s-button-l" data-go="pick" data-key="next"${chosen.length ? '' : ' disabled'}>다음</button>${chosen.length ? '' : '<span class="s-help">하나 이상 골라 주세요.</span>'}</div>`}
  </section>`;
}

// ───────── 2. 구성 고르기 ─────────
// 채널마다 카드 세 장 중에서 골라요. 여러 채널을 골랐으면 아마존 → 쇼피파이 → 메타 → 틱톡 순서로 한 채널씩 보여 줘요 (1/2 → 2/2).
//   · Amazon: Beginner·Starter 중 하나 (그 단계의 기본 구성이 견적에 들어가요)
//   · Shopify·Meta·TikTok: 패키지 두 개 중 하나 (고른 패키지만 견적에 들어가요)
//   · 오른쪽 흐린 카드: 같이 담을 수 있는 항목 (‘함께 담기’)
// 카드에 쓰는 항목은 시트 항목명으로 찾아요. 이름을 바꾸면 여기도 같이 바꿔 주세요.
const CHANNEL_PICKS = {
  AMZ: {main: [], extra: ['광고 전환용 랜딩페이지 제작']},
  SHP: {main: ['Shopify 프리미엄 자사몰 제작', 'Shopify 종합 운영 대행'], extra: ['Meta 광고계정 초기 세팅']},
  META: {main: ['Meta 광고계정 초기 세팅', 'Meta 광고 운영 대행'], extra: ['광고 전환용 랜딩페이지 제작']},
  TT: {main: ['TikTok Shop 계정 개설 및 계정 세팅', 'TikTok Shop 프리미엄 운영'], extra: ['광고 크리에이티브 USP 테스트']},
};
const findItem = title => [...catalog.packages, ...catalog.services].find(i => i.title === title);
const mainItems = id => (CHANNEL_PICKS[id]?.main || []).map(findItem).filter(Boolean);
// 흐린 카드가 다른 고른 채널의 메인 카드와 같으면 빼요 (그 채널 차례에 고르면 되니까).
const extraItems = id => (CHANNEL_PICKS[id]?.extra || []).map(findItem).filter(Boolean)
  .filter(item => !state.platforms.some(p => p !== id && mainItems(p).some(m => m.id === item.id)));
const planExtras = new Set(); // ‘함께 담기’로 고른 항목 id
const pickOrder = () => CH_ORDER.filter(id => state.platforms.includes(id));
let pickFocus = null; // ‘이전 채널’로 돌아간 채널 (없으면 아직 안 고른 첫 채널)
const pickingChannel = () => (state.platforms.includes(pickFocus) ? pickFocus : pickOrder().find(id => !core.isDecided(state, id)) || pickOrder()[0]);
const shortName = t => String(t).replace(/^(Shopify|TikTok Shop|Meta)\s+/, '');
// ⚠ 지금은 90%대 숫자를 무작위로 보여 줘요 (화면을 열 때마다 바뀌어요). 근거 있는 수치가 정해지면 여기만 바꾸면 돼요.
const PLAN_STAT = (90 + Math.random() * 9.99).toFixed(2);
let graphPlayed = false; // 활용 % 숫자는 처음 한 번만 올라가요

// Amazon 카드: 두 단계를 나란히 (Beginner 왼쪽). 그 단계에만 있는 서비스를 먼저 보여 주고, 같은 서비스는 ‘공통 서비스’로 접어 둬요.
const PICK_ORDER = ['Beginner', 'Starter'];
const lineKey = l => `${l.itemId}:${l.billing === 'MONTHLY' || l.billing === 'PERFORMANCE' ? '' : l.qty}`;
// 금액 대신 요율로 받는 서비스(예: 성공 수수료 '총매출 * 3%')는 요율을 함께 보여 줘서, 이름이 같아도 차이가 보이게 해요.
const rateOf = l => [...catalog.services, ...catalog.packages].find(i => i.id === l.itemId)?.priceText?.replace(/\s*\*\s*/g, ' × ') || '';
const descOf = l => [...catalog.services, ...catalog.packages].find(i => i.id === l.itemId)?.description?.trim() || '';
// 줄을 누르면 그 아래에 서비스 설명이 펼쳐져요.
function tierItem(l, extra, tier) {
  const note = l.billing === 'MONTHLY' || l.billing === 'PERFORMANCE' ? rateOf(l) : l.qty > 1 ? `${l.qty.toLocaleString('en-US')}${l.unit}` : '';
  const qty = note ? ` <span class="cq-plan-qty">${h(note)}</span>` : '';
  const id = `desc-${tier}-${h(l.itemId)}`;
  return `<li${extra ? ' class="is-extra"' : ''}><button type="button" class="cq-plan-row" aria-expanded="false" aria-controls="${id}" data-desc="${id}" data-key="${id}-btn"><span class="cq-plan-arrow" aria-hidden="true">${ICON.down}</span><span class="cq-plan-text">${h(l.title)}${qty}</span></button><p class="cq-plan-info" id="${id}" hidden>${h(descOf(l) || '아직 설명이 없어요.')}</p></li>`;
}
const partsOf = item => (item.components || []).map(k => ({sv: catalog.services.find(sv => sv.id === k.serviceId), qty: Number(k.quantity) || 1})).filter(x => x.sv)
  .map(({sv, qty}) => ({itemId: sv.id, title: sv.title, billing: sv.billing, qty, unit: ''}));
const partsList = (item, key) => { const parts = partsOf(item); return parts.length ? `<p class="cq-plan-label is-extra">포함 서비스 <span>${parts.length}개</span></p><ul class="cq-plan-list">${parts.map(l => tierItem(l, true, key)).join('')}</ul>` : ''; };
function tierCardMarkup(tier, quote, otherKeys, lead) {
  const lines = quote.lines;
  const extra = lines.filter(l => !otherKeys.has(lineKey(l))).sort((a, b) => (a.billing === 'PERFORMANCE') - (b.billing === 'PERFORMANCE')), common = lines.filter(l => otherKeys.has(lineKey(l)));
  const other = PICK_ORDER.find(t => t !== tier);
  return `<article class="cq-plan-card${lead ? ' is-lead' : ''}" aria-labelledby="pick-${tier}">
    <div class="cq-plan-top">
      <h3 class="cq-plan-name" id="pick-${tier}">${tier}</h3>
      <p class="cq-plan-desc">${h(tierText(tier))}</p>
      <p class="cq-plan-price"><strong>CUSTOM</strong></p>
      <button type="button" class="cq-plan-cta" data-pick-tier="${tier}" data-key="pick-${tier}"${lines.length ? '' : ' disabled'}>${tier}로 견적 보기</button>
    </div>
    <div class="cq-plan-body">
      ${extra.length ? `<p class="cq-plan-label is-extra">${h(other)}에는 없는 서비스 <span>${extra.length}개</span></p><ul class="cq-plan-list">${extra.map(l => tierItem(l, true, tier)).join('')}</ul>` : `<p class="cq-plan-label">${h(other)}와 같은 서비스로 구성돼요</p>`}
      ${common.length ? `<details class="cq-plan-more"><summary>공통 서비스 ${common.length}개</summary><ul class="cq-plan-list">${common.map(l => tierItem(l, false, tier)).join('')}</ul></details>` : ''}
      ${lines.length ? '' : '<p class="s-help">이 단계에 담긴 서비스가 아직 없어요. TIER 시트를 확인해 주세요.</p>'}
    </div>
  </article>`;
}
// 패키지 카드 (Shopify·Meta·TikTok): 포함 서비스는 패키지 구성이에요. 견적에는 고른 패키지만 들어가요.
function pkgCardMarkup(item, lead) {
  const key = `pick-pkg-${h(item.id)}`;
  return `<article class="cq-plan-card${lead ? ' is-lead' : ''}" aria-labelledby="${key}">
    <div class="cq-plan-top">
      <h3 class="cq-plan-name" id="${key}">${h(shortName(item.title))}</h3>
      <p class="cq-plan-desc">${h(item.description || '')}</p>
      <p class="cq-plan-price"><strong>CUSTOM</strong></p>
      <button type="button" class="cq-plan-cta" data-pick-pkg="${h(item.id)}" data-key="${key}-cta">이 구성으로 견적 보기</button>
    </div>
    <div class="cq-plan-body">${partsList(item, `pkg-${item.id}`)}</div>
  </article>`;
}
// 흐린 카드 (메인이 아님): ‘함께 담기’로 켜고 끌 수 있어요. 카드 전체에 아주 흐린 색이 천천히 움직여요.
function planExtraCards(id) {
  return extraItems(id).map(item => {
    const on = planExtras.has(item.id), key = `pextra-${h(item.id)}`;
    return `<article class="cq-plan-card is-glass${on ? ' is-on' : ''}" aria-labelledby="${key}-h">
    <div class="cq-plan-top">
      <p class="cq-plan-stat">클라이언트 <strong data-roll-pct="${PLAN_STAT}">${graphPlayed ? `${PLAN_STAT}%` : '0.00%'}</strong>가 함께 활용해요</p>
      <h3 class="cq-plan-name" id="${key}-h">${h(item.title)}</h3>
      <p class="cq-plan-desc">${h(item.description || '어느 단계든 함께 담을 수 있어요')}</p>
      <p class="cq-plan-price"><strong>CUSTOM</strong></p>
      <button type="button" class="cq-plan-cta" aria-pressed="${on}" data-plan-extra="${h(item.id)}" data-key="${key}">${on ? `${ICON.check} 함께 담았어요` : '함께 담기'}</button>
    </div>
    <div class="cq-plan-body">${partsList(item, 'extra')}</div>
  </article>`;
  }).join('');
}
// 패키지 카드도 Amazon 카드와 같은 크기: Amazon 목록 줄 수만큼 아래 칸 최소 높이를 잡아요 (넓은 화면에서만).
function amazonRows() {
  const amz = core.togglePlatform(core.newState(), 'AMZ');
  const lines = Object.fromEntries(PICK_ORDER.map(t => [t, core.buildQuote(catalog, core.pickTier(amz, 'AMZ', t)).lines]));
  const keys = Object.fromEntries(PICK_ORDER.map(t => [t, new Set(lines[t].map(lineKey))]));
  return Math.max(...PICK_ORDER.map((t, i) => { const other = keys[PICK_ORDER[1 - i]]; const extra = lines[t].filter(l => !other.has(lineKey(l))).length; return extra + (extra < lines[t].length ? 1.3 : 0); }));
}
function pickMarkup() {
  const id = pickingChannel(), order = pickOrder(), at = order.indexOf(id);
  let cards;
  if (id === 'AMZ') {
    const amz = core.togglePlatform(core.newState(), 'AMZ');
    const quotes = Object.fromEntries(PICK_ORDER.map(t => [t, core.buildQuote(catalog, core.pickTier(amz, 'AMZ', t))]));
    const keys = Object.fromEntries(PICK_ORDER.map(t => [t, new Set(quotes[t].lines.map(lineKey))]));
    cards = PICK_ORDER.map((t, i) => tierCardMarkup(t, quotes[t], keys[PICK_ORDER[1 - i]], t === 'Starter')).join(''); // Starter 카드만 색을 입혀 강조해요
  } else cards = mainItems(id).map((item, i) => pkgCardMarkup(item, i === 1)).join(''); // 두 번째 카드를 가장 진하게
  const extras = planExtraCards(id);
  const back = at > 0
    ? `<button type="button" class="s-button s-button-outline s-button-l" data-pick-back="${order[at - 1]}" data-key="pick-back">이전 채널 (${h(labelOf(order[at - 1]))})</button>`
    : '<button type="button" class="s-button s-button-outline s-button-l" data-go="select">채널 다시 고르기</button>';
  return `<section class="s-panel cq-plan" aria-labelledby="cq-h">
    <p class="cq-plan-eyebrow">${h(labelOf(id))}${order.length > 1 ? ` · ${at + 1} / ${order.length}` : ''}</p>
    <h2 class="s-heading" id="cq-h" tabindex="-1" data-heading>어떤 구성으로 시작할까요?</h2>
    <div class="cq-plan-grid${id === 'AMZ' ? '' : ' is-pkg'}${extras ? ' has-extra' : ''}"${id === 'AMZ' ? '' : ` style="--amz-rows:${amazonRows()}"`}>${cards}${extras}</div>
    <div class="s-actions">${back}</div>
  </section>`;
}
// 채널 하나를 고르면 다음 채널로, 다 고르면 견적으로 가요.
function afterPick(id) {
  pickFocus = null;
  // 흐린 카드: 켠 것은 담고, 끈 것은 빼요.
  for (const item of extraItems(id)) if (!planExtras.has(item.id)) state = core.removeLine(state, 'EXTRA', item.id);
  const addable = new Map(core.addableItems(catalog, state).map(a => [a.itemId, a]));
  for (const item of extraItems(id)) { const a = addable.get(item.id); if (planExtras.has(item.id) && a) state = core.addLine(state, a.owner, item.id); }
  if (pickOrder().some(p => !core.isDecided(state, p))) { pendingFocus = 'heading'; render(); return app.scrollIntoView({block: 'start', behavior: 'smooth'}); }
  return go('quote');
}

// ───────── 3. 견적 ─────────
// 다음 할인 구간 안내 문구: “20개 더 담으면 5% 수량 할인이 적용돼 ₩3,000,000이 할인돼요”
function nudgeText(line) {
  const n = line.volumeNudge, verb = line.billing === 'MONTHLY' || line.billing === 'PERFORMANCE' ? '더 계약하면' : '더 담으면';
  return `<strong>${n.add.toLocaleString('en-US')}${h(line.unit)}</strong> ${verb} <strong class="cq-nudge-save">${won(n.saving)}</strong> 할인`; // 짧게: 몇 %인지는 버튼에
}
// 안내 옆 버튼 하나로 바로 다음 할인 구간 수량까지 담아요.
const nudgeButton = (line, place) => line.volumeNudge && !line.locked
  ? `<button type="button" class="s-button s-button-s cq-nudge-apply" data-apply-nudge="${line.owner}:${h(line.itemId)}:${line.volumeNudge.target}" data-key="${place}-nudge-${h(line.itemId)}" aria-label="${line.volumeNudge.target.toLocaleString('en-US')}${h(line.unit)}로 바꾸고 ${line.volumeNudge.rate}% 할인 받기">${line.volumeNudge.rate}% 할인 받기</button>` : '';

// 가장 높은 수량 할인 구간에 닿았을 때: “👑 최고 할인을 받고 있어요! (수량 할인 10%)”
const topText = () => '<strong>최대 할인 받는 중</strong>'; // 짧게, 왕관 없이 (몇 %인지는 금액 아래에)

// 견적 확인 화면의 단가·금액은 정가 기준이고, 수량 할인으로 빠지는 금액만 금액 아래에 덧붙여요 (혜택 할인 등은 ‘견적 세부내용 보기’에서 보여 줘요).
function lineRow(line) {
  const priced = typeof line.unitPrice === 'number';
  const price = priced ? `${won(line.listPrice ?? line.unitPrice)}${line.billing === 'MONTHLY' ? ' / 월' : ''}` : (line.priceText || '단가 확정').replace(/\s*\*\s*/g, ' × ');
  const isNumber = typeof line.amount === 'number';
  const shownAmount = isNumber ? line.listAmount : line.amount;
  const attrs = `data-line="${line.owner}:${h(line.itemId)}"`;
  const notes = []; // 정보 줄이기: 패키지/단일·청구 방식 글자는 빼고, 수량을 고를 때 필요한 것만 남겨요.
  if (line.monthlyMinimum) notes.push(`월 최소 ${line.monthlyMinimum}`);
  const stepNote = line.step > 1 && !line.locked && line.unit !== '개월' ? `<small class="cq-qty-step">${line.step}${h(line.unit)}씩 늘고 줄어요</small>` : '';
  if (line.volumeNext && !line.volumeNudge) notes.push(`${line.volumeNext.from.toLocaleString('en-US')}${line.unit} 이상 ${line.volumeNext.rate}% 할인`);
  const quantity = line.locked
    ? `<span class="s-qty-static">${line.qty.toLocaleString('en-US')}${h(line.unit)}</span>`
    : `${numberField({id: `qty-${h(line.itemId)}`, key: `qty-${h(line.itemId)}`, value: line.qty, min: line.min, max: 9999, step: line.step, unit: line.unit, label: `${line.title} 수량`, attrs, compact: true, hideLabel: true})}${line.overridden ? `<button type="button" class="s-link s-reset" data-reset="${line.owner}:${h(line.itemId)}" data-key="reset-${h(line.itemId)}">기본 수량으로</button>` : ''}${stepNote}`;
  const action = line.locked || line.fixed
    ? '' // 고정 구성은 위쪽 '정해진 구성' 표시 하나로 알려요 (시딩은 수량만 바꾸고 빼기는 없어요)
    : `<button type="button" class="s-button s-button-outline s-button-s" data-remove="${line.owner}:${h(line.itemId)}" data-key="remove-${h(line.itemId)}" aria-label="${h(line.title)} 빼기">빼기</button>`;
  const incId = `inc-${h(line.itemId)}`;
  const includes = line.includes?.length ? `<div class="cq-line-includes"><button type="button" class="cq-inc-toggle" aria-expanded="false" aria-controls="${incId}" data-desc="${incId}" data-key="${incId}-btn"><span class="cq-plan-arrow" aria-hidden="true">${ICON.down}</span>세부 정보</button><ul id="${incId}" hidden>${line.includes.map(item => `<li>${h(item.title)}${item.quantity > 1 ? ` × ${item.quantity.toLocaleString('en-US')}` : ''}</li>`).join('')}</ul></div>` : '';
  return `<tr${line.volumeTop || line.added ? ` class="${[line.volumeTop ? 'is-top' : '', line.volumeTop && freshTops.has(`${line.owner}:${line.itemId}`) ? 'is-fresh' : '', line.added ? 'is-added' : ''].filter(Boolean).join(' ')}"` : ''}><th scope="row">${line.added ? addedTag : ''}${line.volumeNudge && !line.locked ? `<span class="cq-nudge-only cq-above">${nudgeButton(line, 'row')}</span>` : ''}${line.volumeTop ? `<span class="cq-nudge cq-top cq-above">${topText(line)}</span>` : ''}${h(line.title)}${descOf(line) ? `<span class="cq-line-desc">${h(descOf(line))}</span>` : ''}${lineHook(line)}<span class="s-meta">${h(notes.filter(Boolean).join(' · '))}</span>${includes}</th><td data-label="수량">${quantity}</td><td class="num" data-label="단가">${h(price)}</td><td class="num" data-label="금액">${isNumber ? `<strong>${won(shownAmount)}</strong>${line.volumeAmount < 0 ? `<small class="cq-vcut"><span>${line.volumeRate}% 할인</span> <b>${cut(line.volumeAmount)}</b></small>` : ''}` : `<span class="s-amount-text">${h(line.amount)}</span>`}</td><td class="s-act">${action}</td></tr>`;
}

// ‘…시딩’ 서비스 이름 아래 한 줄 안내: 수량에 맞춰 ‘약 N명’ 숫자가 올라가고 내려가요.
// ⚠ REACH_RATE 와 서비스별 두 자리 수는 임시 값이에요. 근거 있는 값이 정해지면 여기만 바꾸면 돼요.
const REACH_RATE = 0.7;
const reachK = id => { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return 10 + (x % 90); }; // 서비스마다 고정된 두 자리 수 (10~99)
const reachOf = line => Math.round((line.qty || 0) * REACH_RATE * reachK(line.itemId));
const reachShown = new Map(); // 직전에 보여 준 숫자 (여기서부터 새 숫자까지 굴러가요)
const lineHook = line => {
  if (!/시딩$/.test(String(line.title || '').trim())) return '';
  const target = reachOf(line), from = reachShown.get(line.itemId) ?? target;
  return `<span class="cq-line-hook">약 <b class="cq-reach" data-reach-key="${h(line.itemId)}" data-reach="${target}">${from.toLocaleString('en-US')}</b>명의 소비자에게 우리 브랜드가 보여요.</span>`;
};
function rollReach(root) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.cq-reach').forEach(el => {
    const key = el.dataset.reachKey, to = Number(el.dataset.reach), from = reachShown.get(key) ?? to;
    reachShown.set(key, to);
    if (calm || from === to) { el.textContent = to.toLocaleString('en-US'); return; }
    const start = performance.now(), dur = 650;
    const tick = now => {
      if (!el.isConnected) return;
      const t = Math.min(1, (now - start) / dur), ease = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(from + (to - from) * ease).toLocaleString('en-US');
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
function groupMarkup(group, index, sectionIndex) {
  const gid = `g-${sectionIndex}-${index}`;
  return `<div class="cq-group"><div class="cq-group-head"><h4 id="${gid}">${h(group.label)}</h4></div><div class="s-table-wrap"><table class="s-table${group.lines.every(l => l.locked || l.fixed) ? ' no-act' : ''}" aria-labelledby="${gid}"><thead><tr><th scope="col">서비스</th><th scope="col">수량</th><th scope="col" class="num">단가</th><th scope="col" class="num">금액</th><th scope="col"><span class="s-vh">작업</span></th></tr></thead><tbody>${group.lines.map(lineRow).join('')}</tbody></table></div></div>`;
}

// ───────── 서비스 더 담기 (모든 단계) ─────────
const unitSuffix = {MONTHLY: ' / 월', PER_UNIT: ' / 개'};
const priceLabel = a => (a.price !== null ? `${won(a.price)}${unitSuffix[a.billing] || ''}` : a.priceText || '단가 확정');
// 고른 판매 채널의 서비스와 공통 서비스(전략·콘텐츠·시딩)만 보여 줘요. ‘기타’ 분류는 숨겨요.
const HIDDEN_CATS = ['ETC'];
const shownAddable = list => list.filter(a => !HIDDEN_CATS.includes(a.category) && (a.platform === 'COMMON' || state.platforms.includes(a.platform)));
const currentAddable = () => shownAddable(core.addableItems(catalog, state));

// 패키지는 ‘세부 정보’를 눌러 어떤 서비스가 들어 있는지 펼쳐 볼 수 있어요 (이미 견적에 있는 서비스는 표시).
let quotedIds = new Set();
function pickIncludes(a) {
  if (a.type !== 'PACKAGE') return '';
  const pkg = catalog.packages.find(p => p.id === a.itemId);
  const parts = (pkg?.components || []).map(k => ({id: k.serviceId, title: catalog.services.find(sv => sv.id === k.serviceId)?.title, qty: k.quantity})).filter(k => k.title);
  if (!parts.length) return '';
  const id = `pinc-${h(a.itemId)}`;
  return `<div class="cq-line-includes cq-pick-inc"><button type="button" class="cq-inc-toggle" aria-expanded="false" aria-controls="${id}" data-desc="${id}" data-key="${id}-btn"><span class="cq-plan-arrow" aria-hidden="true">${ICON.down}</span>세부 정보 · ${parts.length}가지 서비스</button><ul id="${id}" hidden>${parts.map(k => `<li>${h(k.title)}${k.qty > 1 ? ` × ${k.qty.toLocaleString('en-US')}` : ''}${quotedIds.has(k.id) ? ' <span class="cq-inc-have">이미 견적에 있어요</span>' : ''}</li>`).join('')}</ul></div>`;
}
function pickItem(a) {
  const meta = [a.categoryLabel, a.billingLabel, priceLabel(a)].filter(Boolean).join(' · ');
  const note = a.inPackages.length ? `<p class="cq-pick-note">${ICON.info}<span>이미 담긴 ‘${h(a.inPackages.join('’, ‘'))}’ 패키지에 포함된 서비스예요. 따로 담으면 금액이 더해져요.</span></p>` : '';
  return `<li class="cq-pick"><div class="cq-pick-main"><p class="cq-pick-title">${h(a.title)}${a.type === 'PACKAGE' ? badge('패키지', 'info') : ''}${nextInfo?.missing.has(a.itemId) ? `<span class="cq-next-tag">${h(nextInfo.name)}</span>` : ''}</p><p class="cq-pick-meta">${h(meta)}</p>${a.description ? `<p class="cq-pick-desc">${h(a.description)}</p>` : ''}${pickIncludes(a)}${note}</div><button type="button" class="s-button s-button-secondary s-button-s" data-add="${a.owner}:${h(a.itemId)}" data-key="add-${h(a.itemId)}" aria-label="${h(a.title)} 담기">담기</button></li>`;
}
// 탭은 견적 표와 같은 분류(전략·아마존·…·시딩)로 나눠요. 맨 앞 ‘다음 단계 서비스’ 탭은 다음 단계에는 있고 지금 견적에는 없는 서비스.
// 기본 탭: 다음 단계가 있으면 그 탭, 가장 높은 단계(Master)면 시딩 탭.
function pickTab(list) {
  if (pick.tab === 'next' && !nextInfo) pick.tab = null;
  if (pick.tab && pick.tab !== 'next' && pick.tab !== 'all' && !list.some(a => a.category === pick.tab)) pick.tab = null;
  return pick.tab ?? (nextInfo ? 'next' : list.some(a => a.category === 'SD') ? 'SD' : 'all');
}
const tabSubset = (list, tab) => tab === 'next' ? list.filter(a => nextInfo?.missing.has(a.itemId)) : tab === 'all' ? list : list.filter(a => a.category === tab);
const pickRows = list => core.filterAddable(tabSubset(list, pickTab(list)), {...pick, platform: 'all'});
function pickListMarkup(list) {
  quotedIds = new Set(core.buildQuote(catalog, state).lines.map(l => l.itemId));
  const rows = pickRows(list);
  if (!rows.length) return `<li class="cq-pick-empty"><p><strong>조건에 맞는 서비스가 없어요</strong></p><p class="s-help">검색어나 채널 선택을 바꿔 보세요.</p><button type="button" class="s-button s-button-outline s-button-s" data-action="pick-reset" data-key="pick-reset">조건 지우기</button></li>`;
  return rows.map(pickItem).join('');
}
const pickCountText = (list, shown) => (shown === list.length ? `서비스 ${list.length}개` : `전체 ${list.length}개 중 ${shown}개`);
function pickChipsMarkup(list) {
  const tab = pickTab(list), count = t => core.filterAddable(tabSubset(list, t), {query: pick.query, platform: 'all'}).length;
  const cats = [...new Map(list.map(a => [a.category, a.categoryLabel])).entries()].sort((x, y) => CAT_ORDER.indexOf(x[0]) - CAT_ORDER.indexOf(y[0]));
  const chip = (id, label, extra = '') => `<button type="button" class="s-chip${extra}${tab === id ? ' is-selected' : ''}" aria-pressed="${tab === id}" data-pick-tab="${h(id)}" data-key="chip-${h(id)}">${h(label)}<span>${count(id)}</span></button>`;
  return (nextInfo ? chip('next', `${nextInfo.name} 서비스`, ' cq-chip-next') : '') + chip('all', '전체') + cats.map(([id, label]) => chip(id, label)).join('');
}
const CAT_ORDER = ['ST', 'AMZ', 'META', 'TT', 'CT', 'SD', 'ETC', 'SHP']; // 견적 표와 같은 순서
function pickerMarkup(addable, quote) {
  const shown = pickRows(addable).length;
  return `<details class="s-accordion cq-add"${pick.open ? ' open' : ''}><summary>${ICON.chevron}<span class="s-accordion-title">서비스 더 담기</span><span class="s-accordion-state">고른 채널과 공통 서비스에서 골라요 · ${addable.length}개</span></summary><div class="cq-add-body">
    <div class="cq-add-tools">
      <div class="s-field cq-search"><label class="s-vh" for="pick-q">서비스 검색</label><div class="s-textfield s-search">${ICON.search}<input id="pick-q" type="search" placeholder="서비스 이름이나 설명으로 찾기" value="${h(pick.query)}" autocomplete="off" data-key="pick-q"></div></div>
      <div class="s-field cq-sort"><label class="s-vh" for="pick-sort">정렬</label><select id="pick-sort" class="s-select" data-key="pick-sort">${core.PICK_SORTS.map(([id, label]) => `<option value="${id}"${pick.sort === id ? ' selected' : ''}>${h(label)}</option>`).join('')}</select></div>
    </div>
    <div class="cq-chips" id="pick-chips" role="group" aria-label="분류로 거르기">${pickChipsMarkup(addable)}</div>
    <p class="s-help cq-pick-count" id="pick-count" role="status">${pickCountText(addable, shown)}</p>
    <ul class="cq-pick-list" id="pick-list">${pickListMarkup(addable)}</ul>
  </div></details>`;
}
// 검색·필터·정렬을 바꿀 때는 목록만 다시 그려서 입력 중인 글자와 커서가 그대로 있게 해요.
function refreshPick() {
  const list = currentAddable(), listEl = document.getElementById('pick-list');
  if (!listEl) return;
  const key = document.activeElement?.dataset?.key;
  listEl.innerHTML = pickListMarkup(list);
  document.getElementById('pick-chips').innerHTML = pickChipsMarkup(list);
  document.getElementById('pick-count').textContent = pickCountText(list, pickRows(list).length);
  listEl.scrollTop = 0;
  if (key && key !== 'pick-q') document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}

function quoteMarkup() {
  let quote = core.buildQuote(catalog, state);
  // Beginner·Starter 만 있는 견적은 SKU 3개로 고정해요 (더 필요하면 따로 상담).
  skuFixed = Object.keys(quote.tiers).length > 0 && !Object.values(quote.tiers).some(core.isEditableTier);
  if (skuFixed && state.sku !== core.LIMITS.sku.min) { state = core.setSku(state, core.LIMITS.sku.min); quote = core.buildQuote(catalog, state); }
  // 방금 최대 할인에 닿은 줄은 한 번 반짝여요.
  const tops = new Set(quote.lines.filter(l => l.volumeTop).map(l => `${l.owner}:${l.itemId}`));
  freshTops = new Set([...tops].filter(k => !lastTops.has(k))); lastTops = tops;
  const addable = shownAddable(core.addableItems(catalog, state, quote));
  const upgraded = state.platforms.filter(id => quote.picked[id] && quote.tiers[id] !== quote.picked[id]);
  const lockedPlatforms = Object.entries(quote.tiers).filter(([id, tier]) => !core.isEditableTier(tier) && !quote.empty.some(e => e.owner === id)).map(([id]) => (id === 'COMMON' ? '공통 항목' : labelOf(id)));
  const tierItems = [...state.platforms.filter(id => quote.tiers[id]).map(id => `<li>${h(labelOf(id))} ${badge(quote.tiers[id])}${upgraded.includes(id) ? `<small class="cq-tier-note">고른 단계 ${h(quote.picked[id])}</small>` : ''}</li>`), quote.tiers.COMMON ? `<li>공통 항목 ${badge(quote.tiers.COMMON)}</li>` : ''].join('');
  const hasLines = quote.lines.length > 0, hasCut = quote.discount.total < 0;
  const sections = quote.sections.map((section, i) => `<section class="cq-section" aria-label="${h(section.title)}"><h3>${h(section.title)}</h3>${section.groups.map((group, j) => groupMarkup(group, j, i)).join('')}</section>`).join('');
  const empty = hasLines ? '' : `<div class="cq-empty"><h3>이 단계로 담을 서비스가 아직 없어요</h3><p>고른 채널에 포함된 서비스가 없어요. 전체 견적에서 서비스를 살펴보거나, 다른 채널을 더해 보세요.</p><div class="s-actions"><a class="s-button s-button-secondary s-button-l" href="estimate.html">전체 견적 보기</a></div></div>`;
  const upgradeAlert = upgraded.length ? alertBox({title: '다음 단계로 바꿔 본 견적이에요', text: `${upgraded.map(id => `${topicOf(id)} 고른 단계(${quote.picked[id]})보다 높은 ${quote.tiers[id]} 단계`).join(', ')}로 담았어요. 엑셀 견적서에도 이 구성으로 나와요.`, actions: upgraded.map(id => `<button type="button" class="s-button s-button-outline s-button-s" data-revert="${id}" data-key="revert-${id}">${h(labelOf(id))} ${h(quote.picked[id])}로 되돌리기</button>`).join(' ')}) : '';
  const alerts = [
    upgradeAlert,
    ...quote.empty.map(e => noServicesAlert(e.owner, e.tier)),
  ].join('');
  const removed = quote.removed.length ? `<div class="cq-removed"><span>뺀 항목</span>${quote.removed.map(r => `<button type="button" class="s-button s-button-outline s-button-s" data-restore="${r.owner}:${h(r.itemId)}" data-key="restore-${h(r.itemId)}" aria-label="${h(r.title)} 다시 담기">${h(r.title)} 다시 담기</button>`).join('')}</div>` : '';
  nextInfo = nextTierInfo(quote);
  const addPanel = pickerMarkup(addable, quote);
  const others = core.PLATFORMS.filter(p => !state.platforms.includes(p.id));
  const morePanel = others.length ? `<section class="cq-more" aria-labelledby="more-h"><h3 id="more-h">다른 채널도 함께 볼까요?</h3><div class="cq-more-actions">${others.map(p => `<button type="button" class="s-button s-button-outline" data-add-platform="${p.id}" data-key="more-${p.id}">+ ${h(p.label)}</button>`).join('')}</div></section>` : '';
  return `<div class="cq-quote">
    <h2 class="s-heading cq-quote-h" id="cq-h" tabindex="-1" data-heading>견적 확인</h2>
    <div class="cq-quote-main">
      <section class="s-surface cq-controls" aria-labelledby="basis-h">
        <h3 id="basis-h" class="s-vh">견적 기준</h3>
        ${numberField({id: 'cq-sku', key: 'sku', value: state.sku, min: core.LIMITS.sku.min, max: skuFixed ? core.LIMITS.sku.min : core.LIMITS.sku.max, step: 1, unit: '개', label: 'SKU 개수', attrs: 'data-top="sku"'})}
        ${numberField({id: 'cq-months', key: 'months', value: state.months, min: core.LIMITS.months.min, max: core.LIMITS.months.max, step: core.LIMITS.months.step, unit: '개월', label: '계약 기간', attrs: 'data-top="months"', help: '6개월 단위'})}
        <div class="s-field s-field-wide"><label class="s-label" for="cq-customer">받는 분</label><div class="s-textfield"><input id="cq-customer" type="text" maxlength="60" placeholder="회사 또는 브랜드 이름" value="${h(state.customer)}" autocomplete="organization" aria-describedby="cq-customer-help"></div><p class="s-vh" id="cq-customer-help">엑셀 견적서의 “수신” 칸에 들어가요.</p></div>
        <p class="cq-min-warn" id="cq-min-warn">${h(lastWarn)}</p>
      </section>
      <!-- 채널별 단계 줄은 정보 줄이기로 뺐어요 (단계는 위쪽 단계 표시에서 '2. 현재 상황'을 눌러 바꿀 수 있어요) -->
      ${compareBanner(quote)}
      ${alerts}${sections}${empty}${removed}${addPanel}${morePanel}
    </div>
    <div class="cq-side">
    <aside class="s-surface cq-summary" aria-labelledby="sum-h">
      <h3 id="sum-h">견적 요약</h3>
      <dl><div><dt>선택한 항목</dt><dd>${quote.lines.length}개</dd></div><div><dt>공급가액 <small>(VAT 별도)</small></dt><dd class="cq-blur">${won(quote.listTotals.supply)}</dd></div><div><dt>부가세 <small>10%</small></dt><dd class="cq-blur">${won(quote.listTotals.vat)}</dd></div><div class="is-total"><dt>총액 <small>(VAT 포함)</small></dt><dd class="cq-blur">${won(quote.listTotals.total)}</dd></div></dl>
      <div class="cq-summary-actions"><button type="button" class="cq-cta" data-action="details" data-key="details" aria-haspopup="dialog"${hasLines ? '' : ' disabled'}>최종 금액 확인하기</button><button type="button" class="cq-restart" data-action="restart" data-key="restart">처음부터</button></div>
    </aside>
    ${Object.keys(quote.tiers).length ? growSteps(quote) : ''}
    </div>
  </div>`;
}

// ───────── 오른쪽 ‘견적 키우기’ 단계 (요약 카드 아래) ─────────
// 단계를 눌러도 아무것도 담지 않아요. 그 자리로 데려가기만 하고, 손님이 직접 늘리거나 담아야 체크돼요.
// ⚠ 지금은 90%대 숫자를 무작위로 보여 줘요 (화면을 열 때마다 바뀌어요). 근거 있는 수치가 정해지면 여기만 바꾸면 돼요.
const rand9x = () => `${90 + Math.floor(Math.random() * 10)}%`;
const GROW_STATS = {seeding: rand9x(), add: rand9x()};
let nextInfo = null; // {name, all: 다음 단계 서비스 전부, missing: 그중 지금 견적에 없는 것, titles}

// 채널마다 지금 단계 → 다음 단계 구성을 비교해요.
function nextTierInfo(quote) {
  const have = new Set([...quote.lines.map(l => l.itemId), ...quote.removed.map(r => r.itemId)]);
  const plans = state.platforms.filter(id => core.nextTierOf(quote.tiers[id])).map(id => {
    const next = core.nextTierOf(quote.tiers[id]), preview = {...state, previewTiers: {...state.previewTiers, [id]: next}}; // 미리 계산만 (저장 안 해요)
    const lines = core.buildQuote(catalog, preview).lines.filter(l => !quote.lines.some(m => m.itemId === l.itemId && !m.added));
    return lines.length ? {next, lines} : null;
  }).filter(Boolean);
  if (!plans.length) return null;
  const lines = plans.flatMap(p => p.lines);
  const missing = lines.filter(l => !have.has(l.itemId) && !HIDDEN_CATS.includes(l.category));
  return {name: plans.length === 1 ? plans[0].next : '다음 단계', all: new Set(lines.map(l => l.itemId)), missing: new Set(missing.map(l => l.itemId)), titles: missing.map(l => l.title)};
}
function growSteps(quote) {
  const seeds = quote.lines.filter(l => l.category === 'SD' && !l.locked);
  const seeded = seeds.some(l => l.qty > l.defaultQty);
  const info = nextInfo, addedNext = info ? quote.lines.filter(l => l.added && info.all.has(l.itemId)) : [];
  const steps = [
    {done: true, title: '서비스 선택 완료', sub: '우리 브랜드에 맞는 기본 구성을 담았어요'},
    ...(seeds.length ? [{done: seeded, title: '시딩 늘리기', act: 'grow-seed',
      sub: seeded ? '더 많은 소비자에게 브랜드가 보이고 있어요' : `빠르게 성장한 클라이언트 <strong>${h(GROW_STATS.seeding)}</strong>가 시딩을 늘렸어요`}] : []),
    ...(info ? [{done: addedNext.length > 0, title: `${h(info.name)} 서비스 더하기`, act: 'grow-add',
      sub: addedNext.length ? `${h(info.name)} 서비스 ${addedNext.length}가지를 더 담았어요` : `매출을 키운 클라이언트 <strong>${h(GROW_STATS.add)}</strong>가 ${h(info.name)} 서비스를 함께 써요`,
      more: !addedNext.length && info.titles.length ? `${h(info.titles[0])}${info.titles.length > 1 ? ` 외 ${info.titles.length - 1}가지` : ''}` : ''}] : []),
  ];
  const next = steps.findIndex(st => !st.done);
  const items = steps.map((st, i) => {
    const cls = `cq-grow-step${st.done ? ' is-done' : ''}${i === next ? ' is-next' : ''}${steps[i + 1]?.done ? ' is-linked' : ''}`;
    const body = `<span class="cq-grow-dot" aria-hidden="true">${st.done ? ICON.check : ''}</span><span class="cq-grow-text"><span class="cq-grow-no">${i + 1}단계</span><span class="cq-grow-title">${st.title}${st.act ? '<span class="cq-grow-go" aria-hidden="true">›</span>' : ''}</span>${st.sub ? `<span class="cq-grow-sub">${st.sub}</span>` : ''}${st.more ? `<span class="cq-grow-more">+ ${st.more}</span>` : ''}</span>`;
    const label = `${i + 1}단계 ${st.title.replace(/<[^>]+>/g, '')} (${st.done ? '완료' : '아직 안 함'})`;
    return `<li class="${cls}">${st.act ? `<button type="button" class="cq-grow-btn" data-action="${st.act}" data-key="${st.act}" aria-label="${h(label)}">${body}</button>` : `<div class="cq-grow-btn" role="group" aria-label="${h(label)}">${body}</div>`}</li>`;
  }).join('');
  return `<section class="s-surface cq-grow" aria-labelledby="grow-h"><h3 id="grow-h" class="cq-grow-h">브랜드를 더 키우는 방법</h3><ol class="cq-grow-list">${items}</ol></section>`;
}
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
// 시딩 늘리기: 시딩 줄로 데려가서 수량 칸에 맞춰 줘요 (수량은 손님이 직접 바꿔요)
function growSeed() {
  const seed = core.buildQuote(catalog, state).lines.find(l => l.category === 'SD' && !l.locked);
  const row = seed && [...app.querySelectorAll('.cq-quote-main tbody tr')].find(tr => [...(tr.querySelector('th')?.childNodes || [])].find(n => n.nodeType === 3)?.textContent?.trim() === seed.title);
  if (!row) return;
  row.scrollIntoView({block: 'center', behavior: smooth()});
  row.querySelector('input[data-input]')?.focus({preventScroll: true});
}
// 다음 단계 서비스 더하기: ‘서비스 더 담기’를 펼치고 다음 단계 서비스 탭을 골라 둬요
function growAdd() {
  Object.assign(pick, {open: true, tab: 'next', query: ''});
  render();
  const panel = app.querySelector('.cq-add');
  panel?.scrollIntoView({block: 'start', behavior: smooth()});
  panel?.querySelector('[data-pick-tab="next"]')?.focus({preventScroll: true});
}

// ───────── 모든 단계 비교 (큰 버튼 → 가운데 창) ─────────
// 채널마다 Beginner → Master 모든 단계를 같은 기준으로 견줘요 (실제 시트 값). 고른 단계보다 높은 단계는 바로 견적에 적용해 보고 언제든 되돌릴 수 있어요.
// 고른 단계보다 낮은 단계는 참고용이에요 (적용하지 않아요).
const objectOf = id => `${labelOf(id)}${hasBatchim(SPOKEN[id] || '') ? '을' : '를'}`;
const signed = value => `${value > 0 ? '+' : '−'}${won(Math.abs(value))}`;
const compare = {platform: null};

function compareBanner(quote) {
  if (!state.platforms.some(id => core.isEditableTier(quote.tiers[id]))) return '';
  return `<section class="cq-compare" aria-labelledby="cmp-h"><div class="cq-compare-text"><p class="cq-eyebrow">단계 비교</p><h3 id="cmp-h">우리 브랜드에는 어떤 단계가 맞을까요?</h3><p>Beginner부터 Master까지, 단계마다 서비스와 금액이 어떻게 달라지는지 한 번에 비교해 보세요.</p></div><button type="button" class="s-button s-button-accent s-button-xl" data-action="compare" data-key="compare" aria-haspopup="dialog">모든 단계 비교하기${ICON.arrow}</button></section>`;
}

function itemLine(r) {
  const amount = typeof r.amount === 'number' ? `${r.qty.toLocaleString('en-US')}${r.unit} · ${won(r.amount)}` : (r.amount || r.priceText || '');
  return `<li><span>${h(r.title)}</span><small>${h([r.categoryLabel, amount].filter(Boolean).join(' · '))}</small></li>`;
}
// 더해지는 서비스는 +, 빠지는 서비스는 − 로 보여 줘요 (색만으로 구분하지 않도록 기호와 글자를 함께 써요).
const signMark = (sign, kind) => `<span class="cq-sign is-${kind}" aria-hidden="true">${sign}</span>`;
function changeGroup(kind, titles) {
  if (!titles.length) return '';
  const add = kind === 'add', sign = add ? '+' : '−', word = add ? '더해져요' : '빠져요';
  const rows = list => `<ul class="cq-change-list" aria-label="${word}">${list.map(t => `<li>${signMark(sign, kind)}<span>${h(t)}</span></li>`).join('')}</ul>`;
  const rest = titles.slice(4);
  return `<div class="cq-change is-${kind}"><p class="cq-change-head">${signMark(sign, kind)}<strong>${word}</strong><span>${titles.length}개</span></p>${rows(titles.slice(0, 4))}${rest.length ? `<details><summary>나머지 ${rest.length}개 더 보기</summary>${rows(rest)}</details>` : ''}</div>`;
}
function changeBlock(option) {
  if (option.isNow || (!option.added.length && !option.dropped.length)) return '';
  return `<div class="cq-changes"><p class="cq-tier-note-line"><strong>지금과 달라지는 점</strong></p>${changeGroup('add', option.added.map(a => a.title))}${changeGroup('drop', option.dropped)}</div>`;
}
function tierCard(p, o) {
  const isNext = o.canApply && o.tier === core.nextTierOf(p.now);
  const badges = [o.isNow ? badge('지금 단계', 'positive') : '', o.isPicked && !o.isNow ? badge('고른 단계', 'neutral') : '', isNext ? badge('다음 단계', 'info') : ''].join('');
  const lead = tierLead(o.tier);
  const stat = o.count
    ? `<div class="cq-tier-stat"><span>${h(p.label)} 서비스</span><strong>${o.count}개</strong></div>`
    : `<div class="cq-tier-stat"><span>${h(p.label)} 서비스</span><strong>없어요</strong></div>`;
  const delta = o.isNow ? '지금 견적이에요' : o.delta === 0 ? '지금과 같아요' : `지금보다 ${signed(o.delta)}`;
  const can = [
    o.editable ? `<li>${ICON.check}<span>서비스를 직접 더하고 빼고, 수량도 바꿀 수 있어요</span></li>` : `<li class="is-off">${ICON.lock}<span>정해진 구성으로 제공돼요</span></li>`,
    o.commonChanged ? `<li>${ICON.check}<span>전략·콘텐츠·시딩 같은 공통 항목이 ${h(o.commonTier)} 구성으로 바뀌어요</span></li>` : '',
  ].join('');
  const services = o.lines.length ? `<details><summary>${h(p.label)} 서비스 ${o.lines.length}개 보기</summary><ul class="cq-tier-items">${o.lines.map(itemLine).join('')}</ul></details>` : `<p class="cq-tier-note-line">이 단계에는 ${h(p.label)} 서비스가 없어요. 전체 견적에서 확인할 수 있어요.</p>`;
  let foot;
  if (o.isNow && p.now !== p.picked) foot = `<button type="button" class="s-button s-button-outline" data-revert="${p.owner}" data-key="cmp-revert-${p.owner}">고른 단계(${h(p.picked)})로 되돌리기</button>`;
  else if (o.isNow) foot = '<p class="cq-tier-ref">지금 담긴 단계예요</p>';
  else if (o.canApply) foot = `<button type="button" class="s-button ${isNext ? 's-button-accent' : 's-button-outline'}" data-upgrade="${p.owner}:${o.tier}" data-key="cmp-up-${p.owner}-${o.tier}">${h(o.tier)}로 바꿔 보기</button>`;
  else if (o.isPicked) foot = `<button type="button" class="s-button s-button-outline" data-revert="${p.owner}" data-key="cmp-revert-${p.owner}">고른 단계(${h(o.tier)})로 되돌리기</button>`;
  else foot = '<p class="cq-tier-ref">참고용이에요 · 고른 단계보다 낮은 단계예요</p>';
  return `<li class="cq-tier${o.isNow ? ' is-now' : ''}${isNext ? ' is-next' : ''}${!o.canApply && !o.isNow && !o.isPicked ? ' is-ref' : ''}" aria-labelledby="tier-${p.owner}-${o.tier}">
    <div class="cq-tier-top"><h4 class="cq-tier-name" id="tier-${p.owner}-${o.tier}">${h(o.tier)}</h4>${badges}</div>
    ${lead ? `<p class="cq-tier-lead">${h(lead)}</p>` : ''}
    <p class="cq-tier-copy">${h(o.copy)}</p>
    ${stat}
    <div class="cq-tier-stat"><span>혜택 적용 공급가액 <small>(VAT 별도)</small></span><strong>${won(o.supply)}</strong><span class="cq-tier-delta">${h(delta)}</span></div>
    <ul class="cq-tier-can">${can}</ul>
    ${changeBlock(o)}
    ${services}
    <div class="cq-tier-foot">${foot}</div>
  </li>`;
}
function compareMarkup(plans) {
  const plan = plans.find(p => p.owner === compare.platform) || plans[0];
  compare.platform = plan.owner;
  const tabs = plans.length > 1 ? `<div class="cq-compare-tabs" role="group" aria-label="채널 고르기">${plans.map(p => `<button type="button" class="s-chip${p.owner === plan.owner ? ' is-selected' : ''}" aria-pressed="${p.owner === plan.owner}" data-cmp-platform="${p.owner}" data-key="cmp-${p.owner}">${h(p.label)}<span>${h(p.now)}</span></button>`).join('')}</div>` : '';
  return `<div class="cq-modal-panel"><header class="cq-modal-head"><div><p class="cq-eyebrow">단계 비교 · ${h(plan.label)}</p><h2 id="modal-h" tabindex="-1">Beginner부터 Master까지 한눈에 비교해요</h2></div><button type="button" class="s-icon-button" data-close aria-label="닫기">${ICON.close}</button></header>
    <p class="cq-modal-lead">현재 견적과 비교한 금액이에요. 직접 추가한 서비스와 수량은 유지하고, 해당 단계의 기본 구성으로 바꿔 볼 수 있어요. 낮은 단계는 비교용이에요.</p>
    ${plan.hasEdits ? '<p class="s-help">추가한 서비스와 직접 정한 수량은 유지돼요. 기본 서비스 구성은 새 단계에 맞춰 바뀌며, 빼 두었던 기본 서비스는 다시 포함돼요.</p>' : ''}
    ${tabs}
    <ul class="cq-tiers" aria-label="${h(plan.label)} 단계별 비교">${plan.options.map(o => tierCard(plan, o)).join('')}</ul></div>`;
}

// ───────── 견적 세부내용 (엑셀 견적서와 같은 구성: 분류별 표 · 소계 · 합계 · 비고) ─────────
// 엑셀에는 할인이 반영된 단가만 들어가요. 화면에서는 같은 표 안에서 정가와 빠진 금액을 작게 덧붙여 보여 줘요.
const cut = value => `−${won(Math.abs(value))}`;
const dateText = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const infoRows = rows => rows.map(([label, value]) => `<div><dt>${h(label)}</dt><dd>${value ? h(value) : '-'}</dd></div>`).join('');

// 세부내용 창에서도 수량·개월수를 바로 고칠 수 있어요 (Beginner·Starter 처럼 고정된 줄은 그대로 보여 줘요).
function sheetQty(l) {
  if (l.locked) return `<span class="cq-dq-static">${l.qty.toLocaleString('en-US')}${h(l.unit)}</span><span class="s-vh"> (고정)</span>`;
  return numberField({id: `dq-${h(l.itemId)}`, key: `dq-${h(l.itemId)}`, value: l.qty, min: l.min, max: 9999, step: l.step, unit: l.unit, label: `${l.title} 수량`, attrs: `data-line="${l.owner}:${h(l.itemId)}"`, compact: true, hideLabel: true});
}
// 세부내용 창: 서비스 | 수량 | 금액 세 칸만. 단가·번호·분류·×/= 는 엑셀에만 남겨요.
function sheetLine(l) {
  const discounted = l.benefitAmount < 0 || l.volumeAmount < 0;
  const amount = typeof l.amount === 'number' ? won(l.amount) : h(l.amount);
  const cuts = [];
  if (l.benefitAmount < 0) cuts.push([l.type === 'PACKAGE' ? '패키지 혜택' : '혜택', cut(l.benefitAmount)]);
  if (l.volumeAmount < 0) cuts.push([`${l.volumeRate}% 할인`, cut(l.volumeAmount)]);
  const cutNote = cuts.map(([name, value]) => `<small class="cq-dcut"><span>${h(name)}</span> <span>${h(value)}</span></small>`).join('');
  const listNote = typeof l.amount === 'number' && discounted ? `<small class="cq-dlist"><s>${won(l.listAmount)}</s></small>` : '';
  const incId = `dinc-${h(l.itemId)}`;
  const includes = l.includes?.length
    ? `<div class="cq-line-includes"><button type="button" class="cq-inc-toggle" aria-expanded="false" aria-controls="${incId}" data-desc="${incId}" data-key="${incId}-btn"><span class="cq-plan-arrow" aria-hidden="true">${ICON.down}</span>세부 정보</button><ul id="${incId}" hidden>${l.includes.map(k => `<li>${h(k.title)}${k.quantity > 1 ? ` × ${k.quantity.toLocaleString('en-US')}` : ''}</li>`).join('')}</ul></div>` : '';
  const top = l.volumeTop ? `<span class="cq-nudge cq-top">${topText(l)}</span>` : '';
  // ‘추가 할인 받기’로 데려왔을 때만 보이는 안내 (빨간 줄과 함께)
  const hint = l.volumeNudge && !l.locked ? `<p class="cq-dhint" hidden>지금 <strong>${l.volumeNudge.add.toLocaleString('en-US')}${h(l.unit)}</strong> 더 추가하면 할인을 받을 수 있어요!</p>` : '';
  return `<tr class="cq-dline${l.volumeTop ? ' is-top' : ''}${l.added ? ' is-added' : ''}" id="dline-${h(l.itemId)}"><th scope="row">${l.added ? addedTag : ''}<span class="cq-dname">${h(l.title)}</span>${hint}${includes}${top}</th><td class="cq-dq" data-label="수량">${sheetQty(l)}</td><td class="cq-da" data-label="금액">${listNote}<strong>${amount}</strong>${cutNote}</td></tr>`;
}
// ───────── 할인가 보기 (정보 남기기) ─────────
// 회사·이름·이메일·전화번호·마케팅 예산을 남기면 할인가로, 건너뛰면 정가로 견적을 보여 주고 내려받아요.
// ⚠ 지금은 남긴 정보를 어디로도 보내지 않아요 (이 화면과 엑셀 ‘받는 분’에만 써요). 받아 보려면 시트 연결(Apps Script 주소)이 필요해요.
let lead = null, leadSkipped = false;
// ⚠ 보유 기간은 회사 개인정보 처리방침에 맞춰 바꿔 주세요.
const PRIVACY_KEEP = '상담이 끝난 뒤 1년';
const BUDGETS = ['월 500만 원 미만', '월 500만~1,000만 원', '월 1,000만~3,000만 원', '월 3,000만 원 이상', '아직 정하지 않았어요'];
// 할인 없이 정가로만 계산한 견적 (정보를 남기지 않았을 때)
function listView(q) {
  const toList = l => typeof l.amount === 'number' && typeof l.listAmount === 'number'
    ? {...l, amount: l.listAmount, unitPrice: l.qty > 0 ? Math.round(l.listAmount / l.qty) : l.unitPrice, benefitAmount: 0, volumeAmount: 0, volumeRate: 0, volumeNudge: null, volumeTop: false}
    : {...l, volumeNudge: null, volumeTop: false};
  const lines = q.lines.map(toList), key = l => `${l.owner}:${l.itemId}`, byKey = new Map(lines.map(l => [key(l), l]));
  const sections = q.sections.map(sec => ({...sec, groups: sec.groups.map(g => ({...g, lines: g.lines.map(l => byKey.get(key(l))), subtotal: g.listSubtotal}))}));
  return {...q, lines, sections, totals: {...q.totals, ...q.listTotals}, discount: {...q.discount, benefit: 0, volume: 0, total: 0, lines: []}};
}
const pricedView = q => lead ? q : listView(q);
function leadMarkup(quote) {
  const save = -quote.discount.total;
  const f = (id, label, input) => `<div class="cq-lead-field"><label for="${id}">${label}</label>${input}</div>`;
  return `<div class="cq-lead" role="dialog" aria-modal="true" aria-labelledby="lead-h"><form class="cq-lead-card" data-lead-form novalidate>
    <p class="cq-lead-eyebrow">정글메이커와 함께</p>
    <h3 id="lead-h">미국 진출에<br>합류하세요</h3>
    <p class="cq-lead-sub">정보를 남기면 할인된 견적을 바로 보여드려요.</p>
    ${save > 0 ? `<p class="cq-lead-save">지금 견적이면 <strong data-roll-to="${save}">${won(0)}</strong> 할인돼요</p>` : ''}
    ${f('lead-company', '회사', `<input id="lead-company" name="company" type="text" maxlength="60" autocomplete="organization" required value="${h(lead?.company || state.customer || '')}" placeholder="회사 또는 브랜드 이름">`)}
    ${f('lead-name', '이름', `<input id="lead-name" name="name" type="text" maxlength="40" autocomplete="name" required placeholder="담당자 이름">`)}
    ${f('lead-email', '이메일', `<input id="lead-email" name="email" type="email" maxlength="80" autocomplete="email" required placeholder="name@company.com">`)}
    ${f('lead-phone', '전화번호', `<input id="lead-phone" name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" required placeholder="010-1234-5678">`)}
    ${f('lead-budget', '마케팅 예산', `<select id="lead-budget" name="budget" required><option value="">선택해 주세요</option>${BUDGETS.map(b => `<option>${h(b)}</option>`).join('')}</select>`)}
    <div class="cq-lead-consents">
      <div class="cq-lead-consent"><label><input type="checkbox" name="privacy" id="lead-privacy" checked> <span><b>[필수]</b> 개인정보 수집·이용 동의</span></label><button type="button" class="cq-lead-more" aria-expanded="false" aria-controls="lead-privacy-info" data-desc="lead-privacy-info">보기</button></div>
      <div id="lead-privacy-info" class="cq-lead-info" hidden>
        <p>수집 항목: 회사, 이름, 이메일, 전화번호, 마케팅 예산</p>
        <p>이용 목적: 견적 안내와 상담</p>
        <p>보유 기간: ${h(PRIVACY_KEEP)}</p>
        <p>동의하지 않으면 할인가 견적을 받을 수 없어요. 대신 정가로 볼 수 있어요.</p>
      </div>
      <div class="cq-lead-consent"><label><input type="checkbox" name="marketing" id="lead-marketing" checked> <span>[선택] 마케팅 정보 수신 동의</span></label></div>
    </div>
    <p class="cq-lead-error" id="lead-error" role="alert"></p>
    <button type="submit" class="cq-cta">할인가 확인하기</button>
    <button type="button" class="cq-restart" data-action="lead-skip">정가로 볼게요</button>
  </form></div>`;
}
function submitLead(form) {
  const data = Object.fromEntries(new FormData(form));
  const err = form.querySelector('#lead-error');
  const bad = !data.company?.trim() ? 'lead-company' : !data.name?.trim() ? 'lead-name' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || '') ? 'lead-email' : !/^\+?[\d\s-]{9,20}$/.test((data.phone || '').trim()) || (data.phone || '').replace(/\D/g, '').length < 9 ? 'lead-phone' : !data.budget ? 'lead-budget' : !data.privacy ? 'lead-privacy' : '';
  if (bad) {
    err.textContent = {'lead-company': '회사 이름을 적어 주세요.', 'lead-name': '이름을 적어 주세요.', 'lead-email': '이메일 주소를 확인해 주세요.', 'lead-phone': '전화번호를 확인해 주세요.', 'lead-budget': '마케팅 예산을 골라 주세요.', 'lead-privacy': '개인정보 수집·이용에 동의해야 할인가를 볼 수 있어요.'}[bad];
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    const el = form.querySelector(`#${bad}`); el.setAttribute('aria-invalid', 'true'); el.focus();
    return;
  }
  lead = {company: data.company.trim(), name: data.name.trim(), email: data.email.trim(), phone: data.phone.trim(), budget: data.budget, consent: {privacy: true, marketing: !!data.marketing}};
  if (!state.customer) state = {...state, customer: lead.company};
  render();
  showSheet({fresh: true, from: 'list'});
  announce('할인가로 바꿨어요.');
}
// 숫자가 도르르 굴러가며 바뀌어요 (from → to)
function rollNumber(el, from, to, dur = 1100) {
  if (!el) return;
  const fmt = n => won(Math.round(n));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) { el.textContent = fmt(to); return; }
  const start = performance.now();
  el.textContent = fmt(from);
  const tick = now => {
    if (!el.isConnected) return;
    const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 4);
    el.textContent = fmt(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function playDiscount(quote) {
  const panel = modalEl?.querySelector('.cq-sheet');
  if (!panel || !lead || quote.discount.total >= 0) return;
  panel.classList.remove('is-reveal'); void panel.offsetWidth; panel.classList.add('is-reveal');
  rollNumber(panel.querySelector('.cq-dresult-total strong'), quote.listTotals.total, quote.totals.total);
  rollNumber(panel.querySelector('.cq-dresult-save strong'), 0, -quote.discount.total);
}

function detailMarkup(full) {
  const quote = pricedView(full), locked = !lead, unlockSave = -full.discount.total;
  const d = quote.discount, t = quote.totals;
  const pct = d.list > 0 ? Math.round(-d.total / d.list * 100) : 0;
  // 맨 위: ‘최종 금액 확인하기’를 누르고 들어온 보람이 있게, 최종 금액과 아낀 금액을 크게 보여 줘요.
  const result = `<section class="cq-dresult" aria-label="최종 금액">
    <p class="cq-dresult-label">최종 금액 <small>VAT 포함 · ${quote.months}개월</small></p>
    <p class="cq-dresult-total">${d.total < 0 ? `<s class="cq-dresult-was"><span class="s-vh">정가 </span>${won(quote.listTotals.total)}</s>` : ''}<strong>${won(t.total)}</strong></p>
    <p class="cq-dresult-sub">공급가액 ${won(t.supply)} + 부가세 ${won(t.vat)}</p>
    ${d.total < 0 ? `<p class="cq-dresult-save"><strong>${won(-d.total)}</strong> 아꼈어요</p>` : ''}
    ${locked && unlockSave > 0 ? `<button type="button" class="cq-dresult-unlock" data-action="lead-open" data-key="lead-open">정보를 남기면 <strong data-roll-to="${unlockSave}">${won(unlockSave)}</strong> 할인돼요 <span aria-hidden="true">›</span></button>` : ''}
  </section>`;
  const sections = quote.sections.map(section => section.groups.map((group, j) => `<section class="cq-dsec" aria-labelledby="dg-${h(group.category)}"><h3 class="cq-dtitle" id="dg-${h(group.category)}">${h(group.label)}</h3><div class="cq-dtable-wrap"><table class="cq-dtable"><thead><tr><th scope="col">서비스</th><th scope="col">수량</th><th scope="col">금액</th></tr></thead><tbody>${group.lines.map(sheetLine).join('')}</tbody></table></div></section>`).join('')).join('');
  // 더 담으면 할인되는 줄이 있으면, 아래 버튼 바로 위에 떠 있는 버튼 하나로 그 줄까지 데려가요 (가장 많이 아낄 수 있는 줄).
  // 할인 받을 줄이 여러 개일 수 있어서 ‘추가 할인 받기’로 묶고, 누를 때마다 다음 줄로 데려가요 (많이 아끼는 줄부터).
  const targets = quote.lines.filter(l => l.volumeNudge && !l.locked).sort((a, b) => b.volumeNudge.saving - a.volumeNudge.saving);
  const float = targets.length ? `<div class="cq-dfloat"><button type="button" class="cq-float-btn" data-scroll-line="${targets.map(l => `dline-${h(l.itemId)}`).join(' ')}" data-key="float-nudge" aria-label="추가 할인 받을 수 있는 서비스로 이동 (${targets.length}개)"><span class="cq-float-txt">추가 할인 받기</span>${ICON.down}</button></div>` : '';
  const notes = `<details class="cq-dnotes"><summary><span class="cq-plan-arrow" aria-hidden="true">${ICON.down}</span>참고 사항</summary><div>${quoteNotes(quote).map(n => `<p>${h(n)}</p>`).join('')}</div></details>`;
  const overlay = locked && !leadSkipped ? leadMarkup(full) : '';
  return `<div class="cq-modal-panel cq-sheet${overlay ? ' has-lead' : ''}"><header class="cq-modal-head"><h2 id="modal-h" class="s-vh" tabindex="-1">최종 견적</h2><button type="button" class="s-icon-button" data-close aria-label="닫기">${ICON.close}</button></header>
    ${result}${sections}${notes}${overlay}
    <div class="cq-detail-actions">${float}<p class="cq-detail-status" id="dl-status" role="status"></p><button type="button" class="cq-restart" data-close>닫기</button><button type="button" class="cq-cta cq-dl" data-action="download" data-key="dl-download" aria-label="이대로 견적서 받기 (엑셀 파일)">이대로 견적서 받기</button></div></div>`;
}

// ───────── 창 (<dialog>) 하나를 두 화면이 나눠 써요 ─────────
let modalEl = null, modalOpener = null, floatStep = -1; // floatStep: ‘추가 할인 받기’를 누를 때마다 다음 줄로
// 세부내용 창에서 고친 수량을 화면과 견적서에 함께 반영하고, 보던 자리를 그대로 지켜요.
function refreshSheet() {
  render();
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return modalEl?.close();
  showSheet();
}
function ensureModal() {
  if (modalEl?.isConnected) return modalEl;
  modalEl = document.createElement('dialog');
  const dialog = modalEl;
  modalEl.setAttribute('aria-labelledby', 'modal-h');
  document.querySelector('.cq-main').append(modalEl);
  // 입력 중에 창 안의 버튼을 누를 때 입력칸이 먼저 사라져 클릭이 없어지지 않게, 포커스를 그대로 둬요.
  dialog.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.target.closest('button') && dialog.querySelector('input[data-input]:focus')) event.preventDefault();
  });
  dialog.addEventListener('change', event => {
    if (!event.target.matches('input[data-input]')) return;
    updateFromInput(event.target);
    // Tab 으로 칸을 옮기는 도중에 창을 다시 그리면 안 돼서, 포커스 이동이 끝난 뒤에 반영해요.
    setTimeout(() => (dialog.open ? refreshSheet() : render()));
  });
  dialog.addEventListener('submit', event => {
    if (!event.target.matches('[data-lead-form]')) return;
    event.preventDefault(); submitLead(event.target);
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.remove();
    if (modalEl === dialog) modalEl = null;
    // 창을 연 버튼이 다시 그려졌어도, 닫으면 그 버튼으로 포커스를 돌려줘요.
    if (modalOpener) app.querySelector(`[data-key="${CSS.escape(modalOpener)}"]`)?.focus({preventScroll: true});
  });
  modalEl.addEventListener('click', event => {
    if (event.target === modalEl) return modalEl.close(); // 어두운 바깥을 누르면 닫기
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.step) {
      const input = button.closest('.s-numberfield').querySelector('input'), step = Number(input.step) || 1;
      input.value = String(Number(input.value || 0) + Number(button.dataset.step) * step);
      updateFromInput(input); return refreshSheet();
    }
    if (button.dataset.scrollLine) {
      const ids = button.dataset.scrollLine.split(' ');
      floatStep = (floatStep + 1) % ids.length;
      const row = modalEl.querySelector(`#${CSS.escape(ids[floatStep])}`);
      if (!row) return;
      row.scrollIntoView({block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      modalEl.querySelectorAll('tr.is-target').forEach(tr => { tr.classList.remove('is-target'); const p = tr.querySelector('.cq-dhint'); if (p) p.hidden = true; });
      row.classList.add('is-target'); const hint = row.querySelector('.cq-dhint'); if (hint) hint.hidden = false;
      row.querySelector('input[data-input]')?.focus({preventScroll: true});
      return;
    }
    if (button.dataset.desc) { const info = document.getElementById(button.dataset.desc); if (info) { info.hidden = !info.hidden; button.setAttribute('aria-expanded', String(!info.hidden)); } return; }
    if (button.dataset.applyNudge) { applyNudge(button.dataset.applyNudge); return refreshSheet(); }
    // 수량을 입력하던 중에 다른 버튼을 누르면, 입력한 수량을 먼저 반영해요 (엑셀에도 들어가요).
    const typing = modalEl.querySelector('input[data-input]:focus');
    const committed = !!typing && typing.value !== typing.defaultValue;
    if (committed) { updateFromInput(typing); render(); }
    if ('close' in button.dataset) return modalEl.close();
    if (button.dataset.action === 'lead-skip') { leadSkipped = true; showSheet({fresh: true}); return; }
    if (button.dataset.action === 'lead-open') { leadSkipped = false; showSheet({fresh: true}); return; }
    if (button.dataset.action === 'show-quote') return openQuoteSheet();
    if (button.dataset.action === 'download') {
      const done = download();
      if (committed) refreshSheet();
      if (done) { const status = modalEl.querySelector('#dl-status'); if (status) status.textContent = '엑셀 견적서를 내려받았어요.'; }
      return;
    }
    if (button.dataset.cmpPlatform) { compare.platform = button.dataset.cmpPlatform; return openCompare({keep: true}); }
    if (button.dataset.upgrade) {
      const [id, tier] = splitPair(button.dataset.upgrade);
      state = core.setUpgrade(state, id, tier); notice = null; pendingFocus = 'heading';
      modalEl.close();
      showToast(`${objectOf(id)} ${tier} 단계로 바꿨어요. 위의 안내에서 언제든 되돌릴 수 있어요.`, true);
      announce(`${labelOf(id)}: ${tier} 단계로 바꿨어요.`);
      return render();
    }
    if (button.dataset.revert) {
      const id = button.dataset.revert;
      state = core.clearUpgrade(state, id); notice = null; pendingFocus = 'heading';
      modalEl.close();
      showToast(`${objectOf(id)} 고른 단계로 되돌렸어요.`);
      announce(`${labelOf(id)}: 고른 단계로 되돌렸어요.`);
      return render();
    }
  });
  return modalEl;
}
function showModal(markup, {narrow = false, keep = false} = {}) {
  const el = ensureModal();
  const scroll = el.scrollTop, focusedKey = document.activeElement?.dataset?.key;
  el.className = `cq-modal${narrow ? ' is-narrow' : ''}`;
  el.innerHTML = markup;
  if (!el.open) { modalOpener = document.activeElement?.dataset?.key || null; el.showModal(); }
  if (keep) { el.scrollTop = scroll; if (focusedKey) el.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`)?.focus({preventScroll: true}); return; }
  el.scrollTop = 0;
  el.querySelector('#modal-h')?.focus({preventScroll: true});
}
function openCompare({keep = false} = {}) {
  const plans = core.tierComparison(catalog, state).filter(plan => core.isEditableTier(plan.picked));
  if (!plans.length) return;
  showModal(compareMarkup(plans), {keep});
}
function openDetails() {
  floatStep = -1;
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return;
  showSheet({fresh: true});
}
function openQuoteSheet() {
  floatStep = -1;
  showSheet({fresh: true});
}
// 견적 세부내용 창을 열어요. 정보를 남겼으면 정가 → 할인가로 숫자가 굴러가요.
function showSheet({fresh = false} = {}) {
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return modalEl?.close();
  showModal(detailMarkup(quote), {narrow: true, keep: !fresh});
  modalEl.classList.toggle('has-lead', !!modalEl.querySelector('.cq-lead'));
  if (modalEl.querySelector('.cq-lead')) {
    modalEl.scrollTop = 0; modalEl.querySelector('.cq-lead input')?.focus({preventScroll: true});
    const n = modalEl.querySelector('.cq-lead [data-roll-to]');
    if (n) setTimeout(() => rollNumber(n, 0, Number(n.dataset.rollTo), 1200), 250);
    return;
  }
  if (fresh) playDiscount(quote);
  const unlock = fresh && modalEl.querySelector('.cq-dresult-unlock [data-roll-to]');
  if (unlock) rollNumber(unlock, 0, Number(unlock.dataset.rollTo), 1300);
}

function render() {
  const focused = focusKey ?? document.activeElement?.dataset?.key;
  focusKey = null;
  const markup = !catalog ? '' : state.phase === 'select' ? selectMarkup() : state.phase === 'pick' ? pickMarkup() : quoteMarkup();
  rendering = true; // 입력 칸이 사라지며 생기는 blur→change 가 다시 render 를 부르지 않도록 막음
  try { app.innerHTML = markup; } finally { rendering = false; }
  syncSheet();
  app.setAttribute('aria-busy', String(!catalog));
  renderSteps();
  rollReach(app);
  const pct = !graphPlayed && app.querySelector('.cq-plan-card.is-glass [data-roll-pct]');
  if (pct) {
    graphPlayed = true;
    const to = Number(pct.dataset.rollPct), start = performance.now(), dur = 1100;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) pct.textContent = `${to.toFixed(2)}%`;
    else { const tick = now => { if (!pct.isConnected) return; const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 3); pct.textContent = `${(to * e).toFixed(2)}%`; if (t < 1) requestAnimationFrame(tick); }; setTimeout(() => requestAnimationFrame(tick), 250); }
  }
  if (pendingFocus === 'heading') { app.querySelector('[data-heading]')?.focus({preventScroll: true}); pendingFocus = null; }
  else if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
  // '담기'를 누르면 위쪽 표가 길어져 목록이 밀려 내려가요. 목록이 보던 자리에 그대로 있게 맞춰 줘요.
  const list = app.querySelector('#pick-list');
  if (list && pickScroll !== null) { list.scrollTop = pickScroll; if (pickAnchor !== null) window.scrollBy({top: list.getBoundingClientRect().top - pickAnchor, behavior: 'instant'}); }
  pickScroll = pickAnchor = null;
}

// ───────── 동작 ─────────
function go(phase) {
  if (phase === 'pick' && !state.platforms.length) return;
  // 앞 채널이 빠졌는데 아직 답하지 않았으면, 다음으로 가기 전에 한 번 물어봐요.
  if (phase === 'pick' && state.phase === 'select') {
    const steps = missingPrereq().filter(id => !preDone.has(id));
    if (steps.length) { preSteps = steps; sheet = 'pre'; render(); return focusSheet(); }
    if (wantsPlan()) { sheet = 'plan'; render(); return focusSheet(); }
  }
  sheet = null;
  if (phase === 'quote' && !core.allDecided(state)) return;
  if (phase === 'quote') quoted = true;
  state = {...state, phase}; notice = null; pendingFocus = 'heading';
  render();
  app.scrollIntoView({block: 'start', behavior: 'smooth'});
}
// 탭은 화면 맨 위(body)에 따로 그려요. 카드들의 효과 때문에 뒤로 깔리지 않게.
let sheetRoot = null;
function syncSheet() {
  const html = catalog && state.phase === 'select' ? (sheet === 'pre' ? preSheet() : sheet === 'plan' ? planSheet() : '') : '';
  if (!sheetRoot) { sheetRoot = document.createElement('div'); sheetRoot.className = 'cq-pop-root'; document.body.append(sheetRoot); sheetRoot.addEventListener('click', onClick); }
  const was = sheetRoot.innerHTML;
  sheetRoot.innerHTML = html;
  if (html && !was.includes('data-roll-sheet')) rollSheetPct();
  else sheetRoot.querySelectorAll('[data-roll-sheet]').forEach(el => { el.textContent = el.dataset.rollSheet; }); // 열려 있는 채로 다시 그릴 땐 숫자 그대로
  document.documentElement.classList.toggle('cq-pop-on', !!html);
}
function focusSheet() { const card = sheetRoot?.querySelector('[data-sheet]'); card?.focus({preventScroll: true}); }
function closeSheet() { sheet = null; render(); app.querySelector('[data-key="next"]')?.focus({preventScroll: true}); }
function download() {
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return false;
  const url = URL.createObjectURL(new Blob([buildQuoteXlsx(pricedView(quote), {customer: state.customer || lead?.company || ''})], {type: XLSX_MIME}));
  const link = document.createElement('a');
  link.href = url; link.download = core.quoteFileName(); document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  if (!modalEl?.open) showToast('엑셀 견적서를 내려받았어요.', true);
  return true;
}
const splitPair = value => { const i = value.indexOf(':'); return [value.slice(0, i), value.slice(i + 1)]; };

function onClick(event) {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const data = target.dataset;
  if (data.action === 'details' || data.action === 'compare') {
    const input = document.activeElement;
    if (input?.matches('input[data-input]') && input.value !== input.defaultValue) applyInput(input);
  }
  if (data.desc) { const info = document.getElementById(data.desc); if (info) { info.hidden = !info.hidden; target.setAttribute('aria-expanded', String(!info.hidden)); } return; }
  if (data.planExtra) { const id = data.planExtra; planExtras.has(id) ? planExtras.delete(id) : planExtras.add(id); render(); app.querySelector(`[data-plan-extra="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); return; }
  if (data.pickTier) { state = core.pickTier(state, 'AMZ', data.pickTier); return afterPick('AMZ'); }
  if (data.pickPkg) {
    // 그 채널의 다른 패키지 카드에서 담았던 것은 빼고, 고른 패키지를 직접 추가로 담아요.
    const id = pickingChannel();
    state = core.pickPackage(state, id);
    for (const it of mainItems(id)) if (it.id !== data.pickPkg) state = core.removeLine(state, 'EXTRA', it.id);
    const a = core.addableItems(catalog, state).find(x => x.itemId === data.pickPkg);
    if (a) state = core.addLine(state, a.owner, data.pickPkg);
    return afterPick(id);
  }
  if (data.pickBack) { pickFocus = data.pickBack; pendingFocus = 'heading'; render(); return app.scrollIntoView({block: 'start', behavior: 'smooth'}); }
  if (data.go) { if (data.go === 'select') { pickFocus = null; planSeen = false; preDone.clear(); } return go(data.go); }
  if ('sheetClose' in data) return closeSheet();
  if (data.pre) {
    const [id, how] = data.pre.split(':');
    preDone.set(id, how);
    if (how === 'add') { selfRun.delete(id); if (!state.platforms.includes(id)) state = core.togglePlatform(state, id); }
    else if (how === 'self') selfRun.add(id); else selfRun.delete(id);
    if (preCurrent()) { render(); return focusSheet(); }
    return go('pick'); // 다 답했으면 다음으로 (아마존·쇼피파이·메타가 모였으면 제안 탭이 떠요)
  }
  if (data.plan) {
    planSeen = true;
    if (data.plan === 'self') return go('pick'); // 채널마다 카드로 직접 고르기
    for (const id of state.platforms) state = core.pickTier(state, id, data.plan);
    sheet = null;
    return go('quote');
  }
  if (data.addPlatform) { state = core.togglePlatform({...state, phase: 'pick'}, data.addPlatform); notice = null; pendingFocus = 'heading'; render(); return app.scrollIntoView({block: 'start', behavior: 'smooth'}); }
  if (data.remove) { const [owner, id] = splitPair(data.remove); state = core.removeLine(state, owner, id); return render(); }
  if (data.restore) { const [owner, id] = splitPair(data.restore); state = core.restoreLine(state, owner, id); return render(); }
  if (data.add) {
    const [owner, id] = splitPair(data.add), li = target.closest('li'), list = app.querySelector('#pick-list');
    const neighbour = li?.nextElementSibling?.querySelector('[data-add]') || li?.previousElementSibling?.querySelector('[data-add]');
    const title = (target.getAttribute('aria-label') || '').replace(/ 담기$/, '');
    state = core.addLine(state, owner, id);
    focusKey = neighbour?.dataset.key || 'pick-q'; pickScroll = list?.scrollTop ?? null; pickAnchor = list ? list.getBoundingClientRect().top : null;
    showToast(`견적에 담았어요: ${title}`, true); announce(`${title}을 견적에 담았어요.`);
    return render();
  }
  if (data.pickTab) { pick.tab = data.pickTab; return refreshPick(); }
  if (data.revert) { state = core.clearUpgrade(state, data.revert); showToast(`${objectOf(data.revert)} 고른 단계로 되돌렸어요.`); announce(`${labelOf(data.revert)}: 고른 단계로 되돌렸어요.`); pendingFocus = 'heading'; return render(); }
  if (data.reset) { const [owner, id] = splitPair(data.reset); state = core.resetQuantity(state, owner, id); return render(); }
  if (data.applyNudge) { focusKey = `qty-${data.applyNudge.split(':')[1]}-input`; applyNudge(data.applyNudge); return render(); }
  if (data.step) {
    const input = target.closest('.s-numberfield').querySelector('input'), step = Number(input.step) || 1;
    checkMin(input, Number(data.step) * step);
    input.value = String(Number(input.value || 0) + Number(data.step) * step);
    return applyInput(input);
  }
  if (data.action === 'compare') { openCompare(); modalOpener = target.closest('button')?.dataset.key || modalOpener; return; }
  if (data.action === 'grow-seed') return growSeed();
  if (data.action === 'grow-add') return growAdd();
  if (data.action === 'details') { openDetails(); modalOpener = target.closest('button')?.dataset.key || modalOpener; return; }
  if (data.action === 'pick-reset') { Object.assign(pick, {query: '', platform: 'all', tab: 'all'}); const q = document.getElementById('pick-q'); if (q) q.value = ''; refreshPick(); return q?.focus(); }
  if (data.action === 'restart') { planSeen = false; preDone.clear(); selfRun.clear(); planExtras.clear(); pickFocus = null; sheet = null; quoted = false; notice = null; Object.assign(pick, {open: false, query: '', platform: 'all', sort: 'default', tab: null}); state = core.newState(); pendingFocus = 'heading'; return render(); }
}
app.addEventListener('click', onClick);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) closeSheet(); });
stepsEl.addEventListener('click', onClick);
// 입력 확정으로 버튼이 교체되기 전에 클릭을 받도록, 견적 창은 클릭 안에서 수량을 먼저 반영해요.
app.addEventListener('pointerdown', event => {
  const action = event.target.closest('button')?.dataset.action;
  if (event.button === 0 && (action === 'details' || action === 'compare') && document.activeElement?.matches('input[data-input]')) event.preventDefault();
});

function updateFromInput(input) {
  if (input.dataset.top) checkMin(input);
  if (input.dataset.top === 'sku') state = core.setSku(state, input.value);
  else if (input.dataset.top === 'months') state = core.setMonths(state, input.value);
  else if (input.dataset.line) { const [owner, id] = splitPair(input.dataset.line); state = core.setQuantity(state, owner, id, input.value); }
}
function applyInput(input) { updateFromInput(input); render(); }
// 다음 할인 구간 수량으로 바로 담고, 어떻게 바뀌었는지 알려 줘요.
function applyNudge(value) {
  const [owner, id, target] = value.split(':');
  state = core.setQuantity(state, owner, id, Number(target));
  const line = core.buildQuote(catalog, state).lines.find(l => l.owner === owner && l.itemId === id);
  if (line) {
    const msg = `${line.title} ${line.qty.toLocaleString('en-US')}${line.unit}로 바꿨어요${line.volumeRate ? ` · 수량 할인 ${line.volumeRate}% 적용` : ''}.`;
    showToast(msg, true); announce(msg);
  }
}

// 검색어 입력 (한글 입력 중에도 입력칸은 그대로 두고 목록만 바꿔요)
app.addEventListener('input', event => { if (event.target.id === 'pick-q') { pick.query = event.target.value; refreshPick(); } });
// 접었다 펼친 상태 기억
app.addEventListener('toggle', event => { if (event.target.matches?.('details.cq-add')) pick.open = event.target.open; }, true);

app.addEventListener('change', event => {
  if (rendering) return;
  const input = event.target;
  if (input.id === 'pick-sort') { pick.sort = input.value; return refreshPick(); }
  if (input.id === 'cq-customer') { state = {...state, customer: input.value.trim()}; return; }
  if (input.matches('input[data-platform]')) { state = core.togglePlatform(state, input.dataset.platform); notice = null; return render(); }
  if (input.matches('input[data-input]')) applyInput(input);
});

// ───────── 데이터 ─────────
function updateStatus(live) {
  if (!catalog) return;
  const date = new Date(catalog.updatedAt).toLocaleString('ko-KR', {timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
  statusEl.textContent = `${live ? '최신 시트' : '저장된 견적'} · ${date}`;
}
function adopt(data, live) { catalog = data; updateStatus(live); render(); }

// 채널 카드 로고: 홈 화면과 같은 로고 목록(data/home-config.json → partnerLogos)을 그대로 써요.
let channelLogos = {};
const LOGO_KEYS = [['amazon', 'AMZ'], ['meta', 'META'], ['shopify', 'SHP'], ['tiktok', 'TT']];
async function loadChannelLogos() {
  try {
    const [home, manifest] = await Promise.all(['data/home-config.json', 'data/asset-manifest.json'].map(f => fetch(new URL(`../${f}`, import.meta.url), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : {}))));
    const found = {};
    for (const item of home.partnerLogos || []) {
      const key = LOGO_KEYS.find(([word]) => String(item.name || '').toLowerCase().includes(word))?.[1];
      const path = manifest.urls?.[item.url];
      if (key && typeof path === 'string' && /^assets\/managed\/[\w.-]+$/.test(path)) found[key] = new URL(`../${path}`, import.meta.url).href;
    }
    channelLogos = found;
    if (state.phase === 'select') render();
  } catch (error) { console.warn('채널 로고:', error.message); }
}

async function init() {
  render();
  loadChannelLogos();
  try { adopt(await loadSnapshot(), false); } catch { /* 시트가 열리면 괜찮아요 */ }
  try { adopt(await loadLiveCatalog(), true); }
  catch (error) {
    console.warn('견적 동기화:', error.message);
    if (!catalog) {
      app.setAttribute('aria-busy', 'false');
      app.innerHTML = alertBox({variant: 'negative', title: '견적 정보를 불러오지 못했어요', text: '잠시 뒤에 새로고침해 주세요.', actions: '<button type="button" class="s-button s-button-secondary s-button-s" data-action="reload">새로고침</button>'});
      app.querySelector('[data-action="reload"]').addEventListener('click', () => location.reload());
      statusEl.textContent = '견적 연결 대기 중';
    }
  }
}
init();
