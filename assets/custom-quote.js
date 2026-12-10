// 맞춤 견적 화면 (목업). 계산 규칙은 custom-quote-core.js, 엑셀 양식은 quote-sheet.js 에 있습니다.
// 화면은 Adobe Spectrum 규칙을 따릅니다 (스타일은 custom-quote.css 머리말 참고).
import {escapeHtml as h, tierLead, tierText as tierTextFor} from './catalog.js';
import {loadSnapshot, loadLiveCatalog} from './catalog-loader.js';
import * as core from './custom-quote-core.js';
import {buildQuoteXlsx} from './quote-sheet.js';
import {XLSX_MIME} from './xlsx.js';

const app = document.getElementById('cq-app');
const stepsEl = document.getElementById('cq-steps');
const statusEl = document.getElementById('data-status');
const liveEl = document.getElementById('cq-live');
const toastRegion = document.getElementById('toast');
let catalog = null, state = core.newState(), quoted = false, rendering = false, pendingFocus = null, focusKey = null, pickScroll = null, pickAnchor = null, notice = null;
// '서비스 더 담기' 화면 상태 (검색어·채널 필터·정렬·열림). 견적이 다시 그려져도 그대로 유지돼요.
const pick = {open: false, query: '', platform: 'all', sort: 'default'};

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
  chevron: svg(`<path d="M6 3l5 5-5 5" ${stroke}/>`, 's-chevron'),
  up: svg(`<path d="M3 10.5l5-5 5 5" ${stroke}/>`),
  down: svg(`<path d="M3 5.5l5 5 5-5" ${stroke}/>`),
  close: svg(`<path d="M3 3l10 10M13 3L3 13" ${stroke}/>`),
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
  const result = decided ? `<div class="s-result">${badge(diag.tier)}<p><strong>${h(topicOf(id))} ${h(tierLead(diag.tier))}예요.</strong><br>${h(tierText(diag.tier))}</p></div>${core.platformServiceCount(catalog, id, diag.tier) === 0 ? noServicesAlert(id, diag.tier) : ''}` : '';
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

// ───────── 서비스 더 담기 (Pro·Master) ─────────
const unitSuffix = {MONTHLY: ' / 월', PER_UNIT: ' / 단위'};
const priceLabel = a => (a.price !== null ? `${won(a.price)}${unitSuffix[a.billing] || ''}` : a.priceText || '단가 확정');
const currentAddable = () => core.addableItems(catalog, state);

function pickItem(a) {
  const meta = [a.categoryLabel, a.billingLabel, priceLabel(a)].filter(Boolean).join(' · ');
  const note = a.inPackages.length ? `<p class="cq-pick-note">${ICON.info}<span>이미 담긴 ‘${h(a.inPackages.join('’, ‘'))}’ 패키지에 포함된 서비스예요. 따로 담으면 금액이 더해져요.</span></p>` : '';
  return `<li class="cq-pick"><div class="cq-pick-main"><p class="cq-pick-title">${h(a.title)}${a.type === 'PACKAGE' ? badge('패키지', 'info') : ''}</p><p class="cq-pick-meta">${h(meta)}</p>${a.description ? `<p class="cq-pick-desc">${h(a.description)}</p>` : ''}${note}</div><button type="button" class="s-button s-button-secondary s-button-s" data-add="${a.owner}:${h(a.itemId)}" data-key="add-${h(a.itemId)}" aria-label="${h(a.title)} 담기">담기</button></li>`;
}
function pickListMarkup(list) {
  const rows = core.filterAddable(list, pick);
  if (!rows.length) return `<li class="cq-pick-empty"><p><strong>조건에 맞는 서비스가 없어요</strong></p><p class="s-help">검색어나 채널 선택을 바꿔 보세요.</p><button type="button" class="s-button s-button-outline s-button-s" data-action="pick-reset" data-key="pick-reset">조건 지우기</button></li>`;
  return rows.map(pickItem).join('');
}
const pickCountText = (list, shown) => (shown === list.length ? `서비스 ${list.length}개` : `전체 ${list.length}개 중 ${shown}개`);
function pickChipsMarkup(list) {
  const counts = core.countByPlatform(list, pick.query);
  return core.PICK_PLATFORMS.map(([id, label]) => `<button type="button" class="s-chip${pick.platform === id ? ' is-selected' : ''}" aria-pressed="${pick.platform === id}" data-pick-platform="${id}" data-key="chip-${id}">${h(label)}<span>${counts[id] || 0}</span></button>`).join('');
}
function pickerMarkup(addable, quote) {
  const editable = Object.values(quote.tiers).some(core.isEditableTier);
  if (!editable) {
    // Beginner·Starter 만 있는 견적은 구성이 정해져 있어요. 막힌 이유를 보여 주고, 위쪽 단계가 열어 주는 것을 알려요.
    return `<div class="s-accordion cq-add is-disabled" role="group" aria-label="서비스 더 담기 (지금은 사용할 수 없어요)"><div class="cq-add-off">${ICON.lock}<span class="s-accordion-title">서비스 더 담기</span><span class="s-accordion-state">Pro·Master 단계에서 고를 수 있어요</span></div></div>`;
  }
  const shown = core.filterAddable(addable, pick).length;
  return `<details class="s-accordion cq-add"${pick.open ? ' open' : ''}><summary>${ICON.chevron}<span class="s-accordion-title">서비스 더 담기</span><span class="s-accordion-state">모든 채널의 서비스에서 골라요 · ${addable.length}개</span></summary><div class="cq-add-body">
    <div class="cq-add-tools">
      <div class="s-field cq-search"><label class="s-vh" for="pick-q">서비스 검색</label><div class="s-textfield s-search">${ICON.search}<input id="pick-q" type="search" placeholder="서비스 이름이나 설명으로 찾기" value="${h(pick.query)}" autocomplete="off" data-key="pick-q"></div></div>
      <div class="s-field cq-sort"><label class="s-vh" for="pick-sort">정렬</label><select id="pick-sort" class="s-select" data-key="pick-sort">${core.PICK_SORTS.map(([id, label]) => `<option value="${id}"${pick.sort === id ? ' selected' : ''}>${h(label)}</option>`).join('')}</select></div>
    </div>
    <div class="cq-chips" id="pick-chips" role="group" aria-label="채널로 거르기">${pickChipsMarkup(addable)}</div>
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
  document.getElementById('pick-count').textContent = pickCountText(list, core.filterAddable(list, pick).length);
  listEl.scrollTop = 0;
  if (key && key !== 'pick-q') document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({preventScroll: true});
}

function quoteMarkup() {
  const quote = core.buildQuote(catalog, state);
  const addable = core.addableItems(catalog, state, quote);
  const previews = core.upgradePreviews(catalog, state, quote);
  const upgraded = state.platforms.filter(id => quote.diagnosed[id] && quote.tiers[id] !== quote.diagnosed[id]);
  const lockedPlatforms = Object.entries(quote.tiers).filter(([id, tier]) => !core.isEditableTier(tier) && !quote.empty.some(e => e.owner === id)).map(([id]) => (id === 'COMMON' ? '공통 항목' : labelOf(id)));
  const tierItems = [...state.platforms.filter(id => quote.tiers[id]).map(id => `<li>${h(labelOf(id))} ${badge(quote.tiers[id])}${upgraded.includes(id) ? `<small class="cq-tier-note">진단 ${h(quote.diagnosed[id])}</small>` : ''}</li>`), quote.tiers.COMMON ? `<li>공통 항목 ${badge(quote.tiers.COMMON)}</li>` : ''].join('');
  const hasLines = quote.lines.length > 0;
  const sections = quote.sections.map((section, i) => `<section class="cq-section" aria-label="${h(section.title)}"><h3>${h(section.title)}</h3>${section.groups.map((group, j) => groupMarkup(group, j, i)).join('')}</section>`).join('');
  const empty = hasLines ? '' : `<div class="cq-empty"><h3>이 단계로 담을 서비스가 아직 없어요</h3><p>고른 채널에 포함된 서비스가 없어요. 전체 견적에서 서비스를 살펴보거나, 다른 채널을 더해 보세요.</p><div class="s-actions"><a class="s-button s-button-secondary s-button-l" href="estimate.html">전체 견적 보기</a></div></div>`;
  const upgradeAlert = upgraded.length ? alertBox({title: '다음 단계로 바꿔 본 견적이에요', text: `${upgraded.map(id => `${topicOf(id)} 진단 결과(${quote.diagnosed[id]})보다 높은 ${quote.tiers[id]} 단계`).join(', ')}로 담았어요. 엑셀 견적서에도 이 구성으로 나와요.`, actions: upgraded.map(id => `<button type="button" class="s-button s-button-outline s-button-s" data-revert="${id}" data-key="revert-${id}">${h(labelOf(id))} ${h(quote.diagnosed[id])}로 되돌리기</button>`).join(' ')}) : '';
  const alerts = [
    upgradeAlert,
    ...quote.empty.map(e => noServicesAlert(e.owner, e.tier)),
    lockedPlatforms.length ? alertBox({title: '구성이 정해진 단계예요', text: `${lockedPlatforms.join(', ')} 서비스는 정해진 구성 그대로 제공돼요. SKU 개수와 계약 기간은 위에서 바꿀 수 있어요.`}) : '',
  ].join('');
  const removed = quote.removed.length ? `<div class="cq-removed"><span>뺀 항목</span>${quote.removed.map(r => `<button type="button" class="s-button s-button-outline s-button-s" data-restore="${r.owner}:${h(r.itemId)}" data-key="restore-${h(r.itemId)}" aria-label="${h(r.title)} 다시 담기">${h(r.title)} 다시 담기</button>`).join('')}</div>` : '';
  const addPanel = pickerMarkup(addable, quote);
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
    ${previews.length ? `<div class="cq-next-rail"><button type="button" class="cq-next-tab" data-action="next-tier" data-key="next-tier" aria-haspopup="dialog"><span>다음 단계 보기</span>${ICON.chevron}</button></div>` : ''}
    <aside class="s-surface cq-summary" aria-labelledby="sum-h">
      <h3 id="sum-h">견적 요약</h3>
      <dl><div><dt>선택한 항목</dt><dd>${quote.lines.length}개</dd></div><div><dt>공급가액 <small>(VAT 별도)</small></dt><dd>${won(quote.totals.supply)}</dd></div><div><dt>부가세 <small>10%</small></dt><dd>${won(quote.totals.vat)}</dd></div><div class="is-total"><dt>총액 <small>(VAT 포함)</small></dt><dd>${won(quote.totals.total)}</dd></div></dl>
      ${quote.totals.hasSettlement ? '<p class="s-help">실비·성과 수수료처럼 “별도 정산”인 항목은 합계에 들어 있지 않아요.</p>' : ''}
      <div class="cq-summary-actions"><button type="button" class="s-button s-button-accent s-button-l" data-action="download" data-key="download"${hasLines ? '' : ' disabled'}>엑셀 내려받기</button><button type="button" class="s-button s-button-outline" data-action="restart" data-key="restart">처음부터 다시</button></div>
    </aside>
  </div>`;
}

// ───────── 다음 단계 보기 (오른쪽 가장자리의 흐린 탭 → 옆 패널) ─────────
// 채널마다 “한 단계 위로 올리면 무엇이 달라지는지”를 실제 시트 값으로 보여 줘요. 마음에 들면 바로 견적에 적용하고, 언제든 되돌릴 수 있어요.
const objectOf = id => `${labelOf(id)}${hasBatchim(SPOKEN[id] || '') ? '을' : '를'}`;
const signed = value => `${value > 0 ? '+' : '−'}${won(Math.abs(value))}`;

function ladderMarkup(from, to) {
  const a = core.TIER_ORDER.indexOf(from), b = core.TIER_ORDER.indexOf(to);
  return `<ol class="cq-ladder" aria-label="단계">${core.TIER_ORDER.map((tier, i) => {
    const kind = tier === from ? 'now' : tier === to ? 'next' : i < a ? 'past' : 'far';
    const word = {now: '현재 단계', next: '다음 단계'}[kind];
    return `<li class="is-${kind}">${h(tier)}${word ? `<span class="s-vh">(${word})</span>` : ''}</li>`;
  }).join('')}</ol>`;
}
function addedItem(a) {
  const amount = typeof a.amount === 'number' ? `${a.qty.toLocaleString('en-US')}${a.unit} · ${won(a.amount)}` : (a.amount || a.priceText || '');
  return `<li><p class="cq-up-item-title">${badge('NEW', 'positive')}${h(a.title)}</p><p class="cq-pick-meta">${h([a.categoryLabel, a.billingLabel, amount].filter(Boolean).join(' · '))}</p>${a.description ? `<p class="cq-pick-desc">${h(a.description)}</p>` : ''}</li>`;
}
function upCard(p, best) {
  const headline = p.addedCount ? `${h(p.to)}가 되면 <strong>서비스 ${p.addedCount}개</strong>가 더해져요` : p.editableGain ? `${h(p.to)}가 되면 <strong>직접 골라 담을 수 있어요</strong>` : `${h(p.to)}로 올리면 <strong>구성이 더 넉넉해져요</strong>`;
  const perks = [
    p.editableGain ? '서비스를 직접 더하고 빼고, 수량도 조절할 수 있어요' : '',
    p.commonChanged ? `전략·콘텐츠·시딩 같은 공통 항목도 ${p.to} 구성으로 올라가요` : '',
    p.increased.length ? `수량이 늘어나는 서비스 ${p.increased.length}개 (${p.increased.slice(0, 2).map(i => `${i.title} ${i.from}→${i.to}${i.unit}`).join(', ')}${p.increased.length > 2 ? ' 외' : ''})` : '',
  ].filter(Boolean);
  const first = p.added.slice(0, 4), rest = p.added.slice(4);
  const price = p.delta === 0
    ? `<p class="cq-up-flat">${p.added.some(a => typeof a.amount !== 'number') ? '합계는 그대로예요. 실비·성과 수수료 같은 별도 정산 항목이 더해져요.' : '합계는 그대로예요.'}</p>`
    : `<div class="cq-up-price"><div><span>지금</span><strong>${won(p.supplyBefore)}</strong></div><span class="cq-up-arrow" aria-hidden="true">${ICON.arrow}</span><div><span>${h(p.to)}</span><strong>${won(p.supplyAfter)}</strong></div><span class="cq-up-delta">${signed(p.delta)}</span></div><p class="s-help">공급가액(VAT 별도), 기본 구성·기본 수량 기준이에요${p.perItem ? ` · 더해지는 서비스 1개당 약 ${won(p.perItem)}` : ''}.</p>`;
  return `<section class="cq-up${best ? ' is-best' : ''}" aria-labelledby="up-${p.owner}">
    <div class="cq-up-top"><h3 id="up-${p.owner}">${h(p.label)}</h3>${best ? badge('가장 많이 더해져요', 'positive') : ''}</div>
    ${ladderMarkup(p.from, p.to)}
    <p class="cq-up-hero">${headline}</p>
    <p class="cq-up-copy">${h(p.copy)}</p>
    ${perks.length ? `<ul class="cq-up-perks">${perks.map(text => `<li>${ICON.check}<span>${h(text)}</span></li>`).join('')}</ul>` : ''}
    ${p.added.length ? `<ul class="cq-up-added">${first.map(addedItem).join('')}</ul>${rest.length ? `<details class="cq-up-more"><summary>나머지 ${rest.length}개 더 보기</summary><ul class="cq-up-added">${rest.map(addedItem).join('')}</ul></details>` : ''}` : ''}
    ${price}
    ${p.dropped.length ? `<p class="s-help cq-up-note">구성이 달라져 빠지는 서비스: ${h(p.dropped.join(', '))}</p>` : ''}
    ${p.hasEdits ? '<p class="s-help cq-up-note">이 채널에서 직접 고친 내용은 기본 구성으로 돌아가요.</p>' : ''}
    <div class="s-actions"><button type="button" class="s-button ${best ? 's-button-accent' : 's-button-outline'}" data-upgrade="${p.owner}:${p.to}" data-key="upgrade-${p.owner}">${h(p.to)}로 바꿔 보기</button></div>
  </section>`;
}
function drawerMarkup(previews) {
  const top = previews.reduce((m, p) => (p.addedCount > (m?.addedCount ?? 0) ? p : m), null);
  const best = previews.length > 1 && top && previews.filter(p => p.addedCount === top.addedCount).length === 1 ? top.owner : previews.length === 1 ? previews[0].owner : null;
  return `<div class="cq-drawer-panel"><header class="cq-drawer-head"><div><p class="cq-eyebrow">다음 단계 미리 보기</p><h2 id="drawer-h" tabindex="-1">한 단계 위에서는 이렇게 달라져요</h2></div><button type="button" class="s-icon-button" data-close aria-label="닫기">${ICON.close}</button></header>
    <p class="s-body">마음에 드는 채널만 골라 견적에 적용해 볼 수 있어요. 적용해도 진단 답변은 그대로이고, 언제든 원래 단계로 되돌릴 수 있어요.</p>
    ${previews.map(p => upCard(p, p.owner === best)).join('')}</div>`;
}

let drawerEl = null;
function ensureDrawer() {
  if (drawerEl) return drawerEl;
  drawerEl = document.createElement('dialog');
  drawerEl.className = 'cq-drawer';
  drawerEl.setAttribute('aria-labelledby', 'drawer-h');
  document.querySelector('.cq-main').append(drawerEl);
  drawerEl.addEventListener('click', event => {
    if (event.target === drawerEl) return drawerEl.close(); // 어두운 바깥을 누르면 닫기
    const button = event.target.closest('button');
    if (!button) return;
    if ('close' in button.dataset) return drawerEl.close();
    if (button.dataset.upgrade) {
      const [id, tier] = splitPair(button.dataset.upgrade);
      state = core.setUpgrade(state, id, tier); notice = null; pendingFocus = 'heading';
      drawerEl.close();
      showToast(`${objectOf(id)} ${tier} 단계로 바꿨어요. 위의 안내에서 언제든 되돌릴 수 있어요.`, true);
      announce(`${labelOf(id)}: ${tier} 단계로 바꿨어요.`);
      render();
    }
  });
  return drawerEl;
}
function openDrawer() {
  const previews = core.upgradePreviews(catalog, state);
  if (!previews.length) return;
  const el = ensureDrawer();
  el.innerHTML = drawerMarkup(previews);
  if (!el.open) el.showModal();
  el.scrollTop = 0;
}

function render() {
  const focused = focusKey ?? document.activeElement?.dataset?.key;
  focusKey = null;
  const markup = !catalog ? '' : state.phase === 'select' ? selectMarkup() : state.phase === 'diagnose' ? diagnoseMarkup() : quoteMarkup();
  rendering = true; // 입력 칸이 사라지며 생기는 blur→change 가 다시 render 를 부르지 않도록 막음
  try { app.innerHTML = markup; } finally { rendering = false; }
  app.setAttribute('aria-busy', String(!catalog));
  renderSteps();
  if (pendingFocus === 'heading') { app.querySelector('[data-heading]')?.focus({preventScroll: true}); pendingFocus = null; }
  else if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
  // '담기'를 누르면 위쪽 표가 길어져 목록이 밀려 내려가요. 목록이 보던 자리에 그대로 있게 맞춰 줘요.
  const list = app.querySelector('#pick-list');
  if (list && pickScroll !== null) { list.scrollTop = pickScroll; if (pickAnchor !== null) window.scrollBy({top: list.getBoundingClientRect().top - pickAnchor, behavior: 'instant'}); }
  pickScroll = pickAnchor = null;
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
  if (data.add) {
    const [owner, id] = splitPair(data.add), li = target.closest('li'), list = app.querySelector('#pick-list');
    const neighbour = li?.nextElementSibling?.querySelector('[data-add]') || li?.previousElementSibling?.querySelector('[data-add]');
    const title = (target.getAttribute('aria-label') || '').replace(/ 담기$/, '');
    state = core.addLine(state, owner, id);
    focusKey = neighbour?.dataset.key || 'pick-q'; pickScroll = list?.scrollTop ?? null; pickAnchor = list ? list.getBoundingClientRect().top : null;
    showToast(`견적에 담았어요: ${title}`, true); announce(`${title}을 견적에 담았어요.`);
    return render();
  }
  if (data.pickPlatform) { pick.platform = data.pickPlatform; return refreshPick(); }
  if (data.revert) { state = core.clearUpgrade(state, data.revert); showToast(`${objectOf(data.revert)} 진단 결과 단계로 되돌렸어요.`); announce(`${labelOf(data.revert)}: 진단 결과 단계로 되돌렸어요.`); pendingFocus = 'heading'; return render(); }
  if (data.reset) { const [owner, id] = splitPair(data.reset); state = core.resetQuantity(state, owner, id); return render(); }
  if (data.step) {
    const input = target.closest('.s-numberfield').querySelector('input'), step = Number(input.step) || 1;
    input.value = String(Number(input.value || 0) + Number(data.step) * step);
    return applyInput(input);
  }
  if (data.action === 'next-tier') return openDrawer();
  if (data.action === 'pick-reset') { Object.assign(pick, {query: '', platform: 'all'}); const q = document.getElementById('pick-q'); if (q) q.value = ''; refreshPick(); return q?.focus(); }
  if (data.action === 'download') return download();
  if (data.action === 'restart') { quoted = false; notice = null; Object.assign(pick, {open: false, query: '', platform: 'all', sort: 'default'}); state = core.newState(); pendingFocus = 'heading'; return render(); }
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
