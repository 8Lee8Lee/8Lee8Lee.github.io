// 맞춤 견적 화면 (목업). 계산 규칙은 custom-quote-core.js, 엑셀 양식은 quote-sheet.js 에 있습니다.
// 화면은 Adobe Spectrum 규칙을 따릅니다 (스타일은 custom-quote.css 머리말 참고).
import {escapeHtml as h} from './catalog.js';
import {loadSnapshot, loadLiveCatalog} from './catalog-loader.js';
import * as core from './custom-quote-core.js';
import {buildQuoteXlsx} from './quote-sheet.js';
import {XLSX_MIME} from './xlsx.js';

const app = document.getElementById('cq-app');
const stepsEl = document.getElementById('cq-steps');
const statusEl = document.getElementById('data-status');
const liveEl = document.getElementById('cq-live');
const toastRegion = document.getElementById('toast');
let catalog = null, state = core.newState(), quoted = false, rendering = false, pendingFocus = null, notice = null;

// 티어 안내 문구 (시트 [M]TIER 의 설명 칸이 채워지면 그 값을 우선 사용합니다)
const TIER_COPY = {
  Beginner: {lead: '처음 시작하는 단계', text: '계정 만들기와 기본 세팅부터, 정해진 구성으로 함께해요.'},
  Starter: {lead: '판매를 막 시작하는 단계', text: '정해진 구성으로 빠르게 시작해요.'},
  Pro: {lead: '성장 단계', text: '필요한 서비스를 직접 고르고 수량도 조절할 수 있어요.'},
  Master: {lead: '확장 단계', text: '전담 체계로 여러 채널을 함께 키워요. 구성과 수량을 자유롭게 조절할 수 있어요.'},
};
const tierText = name => catalog?.tiers.find(t => t.name === name)?.description || TIER_COPY[name].text;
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
  chevron: svg(`<path d="M6 3l5 5-5 5" ${stroke}/>`, 's-chevron'),
  up: svg(`<path d="M3 10.5l5-5 5 5" ${stroke}/>`),
  down: svg(`<path d="M3 5.5l5 5 5-5" ${stroke}/>`),
  close: svg(`<path d="M3 3l10 10M13 3L3 13" ${stroke}/>`),
  info: svg('<circle cx="8" cy="8" r="7.5" fill="currentColor"/><path d="M8 7.2v4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="4.7" r="1.05" fill="#fff"/>', 's-alert-icon'),
  checkCircle: svg('<circle cx="8" cy="8" r="7.5" fill="#fff"/><path d="M4.6 8.4l2.4 2.3 4.4-4.7" fill="none" stroke="#05834e" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>', 's-toast-icon'),
  alert: svg('<path d="M8 1.2l7.2 12.6H.8z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><path d="M8 6v3.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="11.6" r=".95" fill="#fff"/>', 's-alert-icon'),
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
const badge = (text, variant = 'neutral') => `<span class="s-badge s-badge-${variant}">${h(text)}</span>`;
const alertBox = ({variant = 'info', title, text, actions = ''}) => `<div class="s-alert${variant === 'info' ? '' : ` s-alert-${variant}`}" role="note">${variant === 'info' ? ICON.info : ICON.alert}<div><p class="s-alert-title">${h(title)}</p>${text ? `<p class="s-alert-text">${h(text)}</p>` : ''}${actions ? `<div class="s-alert-actions">${actions}</div>` : ''}</div></div>`;
const fullQuoteLink = (secondary = true) => `<a class="s-button ${secondary ? 's-button-secondary' : 's-button-outline'} s-button-s" href="estimate.html">전체 견적 보기</a>`;

// Beginner·Starter 에 이 채널 서비스가 없는 것은 정상입니다. 전체 견적으로 안내해요.
// TODO(패키지): 채널 확장 패키지가 생기면 이 자리에서 “이 패키지를 더 담아 보세요”를 보여 주세요.
const noServicesAlert = (id, tier) => alertBox({title: `${tier} 단계에는 ${labelOf(id)} 서비스가 포함되지 않아요`, text: `${labelOf(id)} 서비스는 전체 견적에서 확인할 수 있어요.`, actions: fullQuoteLink()});

function numberField({id, key, value, min, max, step, unit, label, attrs = '', help = '', compact = false, hideLabel = false}) {
  const described = help ? ` aria-describedby="${id}-help"` : '';
  return `<div class="s-field">${hideLabel ? '' : `<label class="s-label" for="${id}">${h(label)}</label>`}<div class="s-numberfield${compact ? ' is-compact' : ''}"><input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" step="${step}" value="${value}" ${hideLabel ? `aria-label="${h(label)}" ` : ''}data-input ${attrs} data-key="${key}-input"${described}>${unit ? `<span class="s-suffix">${h(unit)}</span>` : ''}<span class="s-stepper"><button type="button" tabindex="-1" data-step="1" ${attrs} aria-label="${h(label)} 늘리기" data-key="${key}-plus">${ICON.up}</button><button type="button" tabindex="-1" data-step="-1" ${attrs} aria-label="${h(label)} 줄이기" data-key="${key}-minus">${ICON.down}</button></span></div>${help ? `<p class="s-help" id="${id}-help">${h(help)}</p>` : ''}</div>`;
}

// ───────── 단계 표시 (Steplist) ─────────
function renderSteps() {
  const ready = core.allDecided(state);
  const items = [['select', '채널 선택', true], ['diagnose', '현재 상황', state.platforms.length > 0], ['quote', '견적 확인', ready]];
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
function selectMarkup() {
  const chosen = state.platforms;
  return `<section class="s-panel" aria-labelledby="cq-h">
    <h2 class="s-heading" id="cq-h" tabindex="-1" data-heading>어떤 채널을 시작하거나 키우고 싶으세요?</h2>
    <p class="s-body">여러 개를 골라도 괜찮아요. 고른 채널만 진단하고, 견적에도 고른 채널만 담아요.</p>
    <fieldset class="s-fieldset"><legend class="s-vh">채널 (여러 개 선택 가능)</legend>
      <div class="s-choice-grid">${core.PLATFORMS.map(p => { const on = chosen.includes(p.id); return `<label class="s-choice${on ? ' is-checked' : ''}"><input type="checkbox" class="s-input-hidden" data-platform="${p.id}" data-key="platform-${p.id}"${on ? ' checked' : ''}><span class="s-checkbox" aria-hidden="true">${ICON.check}</span><span class="s-choice-text"><strong>${h(p.label)}</strong><small>${h(p.blurb)}</small></span></label>`; }).join('')}</div>
    </fieldset>
    <div class="s-actions"><button type="button" class="s-button s-button-accent s-button-l" data-go="diagnose" data-key="next"${chosen.length ? '' : ' disabled'}>다음</button>${chosen.length ? '' : '<span class="s-help">하나 이상 골라 주세요.</span>'}</div>
  </section>`;
}

// ───────── 2. 현재 상황 (질문) ─────────
function questionMarkup(id, qid, answers) {
  const q = core.question(id, qid), value = answers[qid], gid = `q-${id}-${qid}`;
  const radios = [true, false].map(answer => `<label class="s-radio"><input type="radio" name="${gid}" value="${answer}" data-answer="${id}:${qid}:${answer}" data-key="answer-${id}-${qid}-${answer}"${value === answer ? ' checked' : ''}><span class="s-radio-mark" aria-hidden="true"></span><span>${core.ANSWER_LABELS[answer]}</span></label>`).join('');
  return `<li class="s-question"><div role="radiogroup" aria-labelledby="${gid}-l"${q.hint ? ` aria-describedby="${gid}-h"` : ''}><p class="s-field-label" id="${gid}-l">${h(q.text)}</p>${q.hint ? `<p class="s-help" id="${gid}-h">${h(q.hint)}</p>` : ''}<div class="s-radios">${radios}</div></div></li>`;
}

function platformCard(id, diag) {
  const decided = Boolean(diag.tier);
  const collapsed = quoted && decided; // 견적을 본 뒤 채널을 추가하면, 이미 끝난 채널은 접어 두고 새 채널만 묻습니다.
  const answers = state.answers[id] || {};
  const result = decided ? `<div class="s-result">${badge(diag.tier)}<p><strong>${h(topicOf(id))} ${h(TIER_COPY[diag.tier].lead)}예요.</strong><br>${h(tierText(diag.tier))}</p></div>${core.platformServiceCount(catalog, id, diag.tier) === 0 ? noServicesAlert(id, diag.tier) : ''}` : '';
  const cleared = notice?.platform === id ? alertBox({title: '앞의 답을 바꿨어요', text: '이어지던 답은 지우고, 새 길로 다시 물어볼게요.'}) : '';
  return `<details class="s-accordion"${collapsed ? '' : ' open'}><summary>${ICON.chevron}<span class="s-accordion-title">${h(labelOf(id))}</span>${decided ? badge(diag.tier) : '<span class="s-accordion-state">질문에 답해 주세요</span>'}</summary><div class="s-accordion-body"><ol class="s-questions">${diag.asked.map(qid => questionMarkup(id, qid, answers)).join('')}</ol>${cleared}${result}</div></details>`;
}

function diagnoseMarkup() {
  const diag = core.diagnosis(state), ready = core.allDecided(state);
  return `<section class="s-panel" aria-labelledby="cq-h">
    <h2 class="s-heading" id="cq-h" tabindex="-1" data-heading>${quoted ? '추가한 채널의 현재 상황을 알려 주세요' : '현재 상황을 알려 주세요'}</h2>
    <p class="s-body">“네”나 “아니요”로 답하면 채널마다 알맞은 단계를 찾아요. 앞의 답을 바꾸면 그 뒤의 답은 지워지고, 새 길로 다시 물어봐요.</p>
    <div class="s-accordion-list">${state.platforms.map(id => platformCard(id, diag[id])).join('')}</div>
    <div class="s-actions"><button type="button" class="s-button s-button-outline s-button-l" data-go="select">채널 다시 고르기</button><button type="button" class="s-button s-button-accent s-button-l" data-go="quote" data-key="to-quote"${ready ? '' : ' disabled'}>견적 확인</button>${ready ? '' : '<span class="s-help">모든 채널의 질문에 답하면 견적을 볼 수 있어요.</span>'}</div>
  </section>`;
}

// ───────── 3. 견적 ─────────
function lineRow(line) {
  const price = typeof line.unitPrice === 'number' ? `${won(line.unitPrice)}${line.billing === 'MONTHLY' ? ' / 월' : ''}` : line.priceText || '단가 확정';
  const isNumber = typeof line.amount === 'number';
  const attrs = `data-line="${line.owner}:${h(line.itemId)}"`;
  const notes = [line.type === 'PACKAGE' ? '패키지' : '단일 서비스', line.billingLabel];
  if (line.skuLinked) notes.push(`SKU ${state.sku}개 기준`);
  if (line.monthlyMinimum) notes.push(`월 최소 ${line.monthlyMinimum}`);
  if (line.step > 1) notes.push(`${line.step}${line.unit} 단위로 조절돼요`);
  const quantity = line.locked
    ? `<span class="s-qty-static">${line.qty.toLocaleString('en-US')}${h(line.unit)}</span>`
    : `${numberField({id: `qty-${h(line.itemId)}`, key: `qty-${h(line.itemId)}`, value: line.qty, min: line.min, max: 9999, step: line.step, unit: line.unit, label: `${line.title} 수량`, attrs, compact: true, hideLabel: true})}${line.overridden ? `<button type="button" class="s-link s-reset" data-reset="${line.owner}:${h(line.itemId)}" data-key="reset-${h(line.itemId)}">기본 수량으로</button>` : ''}`;
  const action = line.locked
    ? `<span class="s-fixed">${ICON.lock}고정</span>`
    : `<button type="button" class="s-button s-button-outline s-button-s" data-remove="${line.owner}:${h(line.itemId)}" data-key="remove-${h(line.itemId)}" aria-label="${h(line.title)} 빼기">빼기</button>`;
  return `<tr><th scope="row">${h(line.title)}<span class="s-meta">${h(notes.filter(Boolean).join(' · '))}${line.added ? badge('추가', 'info') : ''}</span></th><td data-label="수량">${quantity}</td><td class="num" data-label="단가">${h(price)}</td><td class="num" data-label="금액">${isNumber ? `<strong>${won(line.amount)}</strong>` : `<span class="s-amount-text">${h(line.amount)}</span>`}</td><td class="s-act">${action}</td></tr>`;
}

function groupMarkup(group, index, sectionIndex) {
  const gid = `g-${sectionIndex}-${index}`;
  return `<div class="cq-group"><div class="cq-group-head"><h4 id="${gid}">${h(group.label)}</h4><span>소계 ${won(group.subtotal)}</span></div><div class="s-table-wrap"><table class="s-table" aria-labelledby="${gid}"><thead><tr><th scope="col">서비스</th><th scope="col">수량</th><th scope="col" class="num">단가</th><th scope="col" class="num">금액</th><th scope="col"><span class="s-vh">작업</span></th></tr></thead><tbody>${group.lines.map(lineRow).join('')}</tbody></table></div></div>`;
}

function quoteMarkup() {
  const quote = core.buildQuote(catalog, state);
  const addable = core.addableItems(catalog, state, quote);
  const lockedPlatforms = Object.entries(quote.tiers).filter(([id, tier]) => !core.isEditableTier(tier) && !quote.empty.some(e => e.owner === id)).map(([id]) => (id === 'COMMON' ? '공통 항목' : labelOf(id)));
  const tierItems = [...state.platforms.filter(id => quote.tiers[id]).map(id => `<li>${h(labelOf(id))} ${badge(quote.tiers[id])}</li>`), quote.tiers.COMMON ? `<li>공통 항목 ${badge(quote.tiers.COMMON)}</li>` : ''].join('');
  const hasLines = quote.lines.length > 0;
  const sections = quote.sections.map((section, i) => `<section class="cq-section" aria-label="${h(section.title)}"><h3>${h(section.title)}</h3>${section.groups.map((group, j) => groupMarkup(group, j, i)).join('')}</section>`).join('');
  const empty = hasLines ? '' : `<div class="cq-empty"><h3>이 단계로 담을 서비스가 아직 없어요</h3><p>고른 채널에 포함된 서비스가 없어요. 전체 견적에서 서비스를 살펴보거나, 다른 채널을 더해 보세요.</p><div class="s-actions"><a class="s-button s-button-secondary s-button-l" href="estimate.html">전체 견적 보기</a></div></div>`;
  const alerts = [
    ...quote.empty.map(e => noServicesAlert(e.owner, e.tier)),
    lockedPlatforms.length ? alertBox({title: '구성이 정해진 단계예요', text: `${lockedPlatforms.join(', ')} 서비스는 정해진 구성 그대로 제공돼요. SKU 개수와 계약 기간은 위에서 바꿀 수 있어요.`}) : '',
  ].join('');
  const removed = quote.removed.length ? `<div class="cq-removed"><span>뺀 항목</span>${quote.removed.map(r => `<button type="button" class="s-button s-button-outline s-button-s" data-restore="${r.owner}:${h(r.itemId)}" data-key="restore-${h(r.itemId)}" aria-label="${h(r.title)} 다시 담기">${h(r.title)} 다시 담기</button>`).join('')}</div>` : '';
  const groupedAdd = [...new Set(addable.map(a => a.categoryLabel))].map(label => `<div class="cq-add-group"><h4>${h(label)}</h4><ul>${addable.filter(a => a.categoryLabel === label).map(a => `<li><span>${h(a.title)}<small>${a.type === 'PACKAGE' ? '패키지 · ' : ''}${h(a.billingLabel)}${a.price !== null ? ` · ${won(a.price)}` : a.priceText ? ` · ${h(a.priceText)}` : ''}</small></span><button type="button" class="s-button s-button-secondary s-button-s" data-add="${a.owner}:${h(a.itemId)}" data-key="add-${h(a.itemId)}" aria-label="${h(a.title)} 담기">담기</button></li>`).join('')}</ul></div>`).join('');
  const addPanel = addable.length ? `<details class="s-accordion cq-add"><summary>${ICON.chevron}<span class="s-accordion-title">서비스 더 담기</span><span class="s-accordion-state">Pro·Master 단계에서 고를 수 있어요</span></summary><div class="cq-add-body">${groupedAdd}</div></details>` : '';
  const others = core.PLATFORMS.filter(p => !state.platforms.includes(p.id));
  const morePanel = others.length ? `<section class="s-surface cq-more" aria-labelledby="more-h"><h3 id="more-h">다른 채널도 함께 살펴볼까요?</h3><p class="s-body">추가한 채널만 이어서 질문드려요. 이미 끝낸 답은 그대로 유지돼요.</p><div class="cq-more-actions">${others.map(p => `<button type="button" class="s-button s-button-outline" data-add-platform="${p.id}" data-key="more-${p.id}">${h(p.label)} 추가</button>`).join('')}</div></section>` : '';
  return `<div class="cq-quote">
    <div class="cq-quote-main">
      <h2 class="s-heading" id="cq-h" tabindex="-1" data-heading>견적 확인</h2>
      <p class="s-body">SKU 개수와 계약 기간을 바꾸면 견적이 바로 바뀌어요. 서비스별 수량은 표에서 조절할 수 있어요.</p>
      <section class="s-surface cq-controls" aria-labelledby="basis-h">
        <h3 id="basis-h">견적 기준</h3>
        ${numberField({id: 'cq-sku', key: 'sku', value: state.sku, min: core.LIMITS.sku.min, max: core.LIMITS.sku.max, step: 1, unit: '개', label: 'SKU 개수', attrs: 'data-top="sku"', help: 'SKU 기준 항목이 이 숫자를 따라요.'})}
        ${numberField({id: 'cq-months', key: 'months', value: state.months, min: core.LIMITS.months.min, max: core.LIMITS.months.max, step: 1, unit: '개월', label: '계약 기간', attrs: 'data-top="months"', help: '월 정액 항목이 이 숫자를 따라요.'})}
        <div class="s-field s-field-wide"><label class="s-label" for="cq-customer">받는 분 <small>(선택)</small></label><div class="s-textfield"><input id="cq-customer" type="text" maxlength="60" placeholder="회사 또는 브랜드 이름" value="${h(state.customer)}" autocomplete="organization" aria-describedby="cq-customer-help"></div><p class="s-help" id="cq-customer-help">엑셀 견적서의 “수신” 칸에 들어가요.</p></div>
      </section>
      <div class="cq-tier-row"><div><p class="cq-tier-label" id="tier-l">채널별 단계</p><ul class="cq-tier-list" aria-labelledby="tier-l">${tierItems}</ul></div><button type="button" class="s-link" data-go="diagnose" data-key="edit-answers">진단 답변 수정</button></div>
      ${quote.tiers.COMMON ? '<p class="s-help cq-common-help">전략·콘텐츠·시딩 같은 공통 항목은 고른 채널 중 가장 높은 단계를 따라요.</p>' : ''}
      ${alerts}${sections}${empty}${removed}${addPanel}${morePanel}
    </div>
    <aside class="s-surface cq-summary" aria-labelledby="sum-h">
      <h3 id="sum-h">견적 요약</h3>
      <dl><div><dt>선택한 항목</dt><dd>${quote.lines.length}개</dd></div><div><dt>공급가액 <small>(VAT 별도)</small></dt><dd>${won(quote.totals.supply)}</dd></div><div><dt>부가세 <small>10%</small></dt><dd>${won(quote.totals.vat)}</dd></div><div class="is-total"><dt>총액 <small>(VAT 포함)</small></dt><dd>${won(quote.totals.total)}</dd></div></dl>
      ${quote.totals.hasSettlement ? '<p class="s-help">실비·성과 수수료처럼 “별도 정산”인 항목은 합계에 들어 있지 않아요.</p>' : ''}
      <div class="cq-summary-actions"><button type="button" class="s-button s-button-accent s-button-l" data-action="download" data-key="download"${hasLines ? '' : ' disabled'}>엑셀 내려받기</button><button type="button" class="s-button s-button-outline" data-action="restart" data-key="restart">처음부터 다시</button></div>
    </aside>
  </div>`;
}

function render() {
  const focused = document.activeElement?.dataset?.key;
  const markup = !catalog ? '' : state.phase === 'select' ? selectMarkup() : state.phase === 'diagnose' ? diagnoseMarkup() : quoteMarkup();
  rendering = true; // 입력 칸이 사라지며 생기는 blur→change 가 다시 render 를 부르지 않도록 막음
  try { app.innerHTML = markup; } finally { rendering = false; }
  app.setAttribute('aria-busy', String(!catalog));
  renderSteps();
  if (pendingFocus === 'heading') { app.querySelector('[data-heading]')?.focus({preventScroll: true}); pendingFocus = null; }
  else if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
}

// ───────── 동작 ─────────
function go(phase) {
  if (phase === 'diagnose' && !state.platforms.length) return;
  if (phase === 'quote' && !core.allDecided(state)) return;
  if (phase === 'quote') quoted = true;
  state = {...state, phase}; notice = null; pendingFocus = 'heading';
  render();
  app.scrollIntoView({block: 'start', behavior: 'smooth'});
}
function download() {
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return;
  const url = URL.createObjectURL(new Blob([buildQuoteXlsx(quote, {customer: state.customer})], {type: XLSX_MIME}));
  const link = document.createElement('a');
  link.href = url; link.download = core.quoteFileName(); document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast('엑셀 견적서를 내려받았어요.', true);
}
const splitPair = value => { const i = value.indexOf(':'); return [value.slice(0, i), value.slice(i + 1)]; };

function onClick(event) {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const data = target.dataset;
  if (data.go) return go(data.go);
  if (data.addPlatform) { state = core.togglePlatform({...state, phase: 'diagnose'}, data.addPlatform); notice = null; pendingFocus = 'heading'; render(); return app.scrollIntoView({block: 'start', behavior: 'smooth'}); }
  if (data.remove) { const [owner, id] = splitPair(data.remove); state = core.removeLine(state, owner, id); return render(); }
  if (data.restore) { const [owner, id] = splitPair(data.restore); state = core.restoreLine(state, owner, id); return render(); }
  if (data.add) { const [owner, id] = splitPair(data.add); state = core.addLine(state, owner, id); showToast('견적에 담았어요.'); return render(); }
  if (data.reset) { const [owner, id] = splitPair(data.reset); state = core.resetQuantity(state, owner, id); return render(); }
  if (data.step) {
    const input = target.closest('.s-numberfield').querySelector('input'), step = Number(input.step) || 1;
    input.value = String(Number(input.value || 0) + Number(data.step) * step);
    return applyInput(input);
  }
  if (data.action === 'download') return download();
  if (data.action === 'restart') { quoted = false; notice = null; state = core.newState(); pendingFocus = 'heading'; return render(); }
}
app.addEventListener('click', onClick);
stepsEl.addEventListener('click', onClick);

function applyInput(input) {
  if (input.dataset.top === 'sku') state = core.setSku(state, input.value);
  else if (input.dataset.top === 'months') state = core.setMonths(state, input.value);
  else if (input.dataset.line) { const [owner, id] = splitPair(input.dataset.line); state = core.setQuantity(state, owner, id, input.value); }
  render();
}

function onAnswer(input) {
  const [platform, qid, value] = input.dataset.answer.split(':');
  const before = Object.keys(state.answers[platform] || {}).length;
  state = core.setAnswer(state, platform, qid, value === 'true');
  const after = state.answers[platform] || {};
  const cleared = before > Object.keys(after).length;
  notice = cleared ? {platform} : null;
  const tier = core.diagnosis(state)[platform].tier;
  announce(`${cleared ? '이어지던 답은 지웠어요. ' : ''}${tier ? `${labelOf(platform)}: ${tier} 단계예요.` : '다음 질문이 나왔어요.'}`);
  render();
}

app.addEventListener('change', event => {
  if (rendering) return;
  const input = event.target;
  if (input.id === 'cq-customer') { state = {...state, customer: input.value.trim()}; return; }
  if (input.matches('input[data-platform]')) { state = core.togglePlatform(state, input.dataset.platform); notice = null; return render(); }
  if (input.matches('input[data-answer]')) return onAnswer(input);
  if (input.matches('input[data-input]')) applyInput(input);
});

// ───────── 데이터 ─────────
function updateStatus(live) {
  if (!catalog) return;
  const date = new Date(catalog.updatedAt).toLocaleString('ko-KR', {timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
  statusEl.textContent = `${live ? '최신 시트' : '저장된 견적'} · ${date}`;
}
function adopt(data, live) { catalog = data; updateStatus(live); render(); }

async function init() {
  render();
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
