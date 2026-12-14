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
// 다음 할인 구간 안내 문구: “20개 더 담으면 5% 수량 할인이 적용돼 ₩3,000,000이 할인돼요”
function nudgeText(line) {
  const n = line.volumeNudge, verb = line.billing === 'MONTHLY' || line.billing === 'PERFORMANCE' ? '더 계약하면' : '더 담으면';
  return `<strong>${n.add.toLocaleString('en-US')}${h(line.unit)}</strong> ${verb} ${n.rate}% 수량 할인이 적용돼 <strong class="cq-nudge-save">${won(n.saving)}</strong>이 할인돼요`;
}
// 안내 옆 버튼 하나로 바로 다음 할인 구간 수량까지 담아요.
const nudgeButton = (line, place) => line.volumeNudge && !line.locked
  ? `<button type="button" class="s-button s-button-s cq-nudge-apply" data-apply-nudge="${line.owner}:${h(line.itemId)}:${line.volumeNudge.target}" data-key="${place}-nudge-${h(line.itemId)}">${line.volumeNudge.target.toLocaleString('en-US')}${h(line.unit)}로 ${line.billing === 'MONTHLY' || line.billing === 'PERFORMANCE' ? '늘리기' : '담기'}</button>` : '';

// 가장 높은 수량 할인 구간에 닿았을 때: “👑 최고 할인을 받고 있어요! (수량 할인 10%)”
const topText = line => `<span aria-hidden="true">👑</span> <strong>최고 할인</strong>을 받고 있어요! <span class="cq-top-rate">(수량 할인 ${line.volumeRate}%)</span>`;

// 견적 확인 화면의 단가·금액은 정가 기준이고, 수량 할인으로 빠지는 금액만 금액 아래에 덧붙여요 (혜택 할인 등은 ‘견적 세부내용 보기’에서 보여 줘요).
function lineRow(line) {
  const priced = typeof line.unitPrice === 'number';
  const price = priced ? `${won(line.listPrice ?? line.unitPrice)}${line.billing === 'MONTHLY' ? ' / 월' : ''}` : line.priceText || '단가 확정';
  const isNumber = typeof line.amount === 'number';
  const shownAmount = isNumber ? line.listAmount : line.amount;
  const attrs = `data-line="${line.owner}:${h(line.itemId)}"`;
  const notes = [line.type === 'PACKAGE' ? '패키지' : '단일 서비스', line.billingLabel];
  if (line.skuLinked) notes.push(`SKU ${state.sku}개 기준`);
  if (line.monthlyMinimum) notes.push(`월 최소 ${line.monthlyMinimum}`);
  if (line.step > 1) notes.push(`${line.step}${line.unit}씩 늘고 줄어요`);
  if (line.volumeNext && !line.volumeNudge) notes.push(`${line.volumeNext.from.toLocaleString('en-US')}${line.unit} 이상 ${line.volumeNext.rate}% 할인`);
  const quantity = line.locked
    ? `<span class="s-qty-static">${line.qty.toLocaleString('en-US')}${h(line.unit)}</span>`
    : `${numberField({id: `qty-${h(line.itemId)}`, key: `qty-${h(line.itemId)}`, value: line.qty, min: line.min, max: 9999, step: line.step, unit: line.unit, label: `${line.title} 수량`, attrs, compact: true, hideLabel: true})}${line.overridden ? `<button type="button" class="s-link s-reset" data-reset="${line.owner}:${h(line.itemId)}" data-key="reset-${h(line.itemId)}">기본 수량으로</button>` : ''}`;
  const action = line.locked
    ? `<span class="s-fixed">${ICON.lock}고정</span>`
    : `<button type="button" class="s-button s-button-outline s-button-s" data-remove="${line.owner}:${h(line.itemId)}" data-key="remove-${h(line.itemId)}" aria-label="${h(line.title)} 빼기">빼기</button>`;
  const includes = line.includes?.length ? `<div class="cq-line-includes"><span>포함 서비스 ${line.includes.length}개</span><ul>${line.includes.map(item => `<li>${h(item.title)}${item.quantity > 1 ? ` × ${item.quantity.toLocaleString('en-US')}` : ''}</li>`).join('')}</ul></div>` : '';
  return `<tr><th scope="row">${h(line.title)}<span class="s-meta">${h(notes.filter(Boolean).join(' · '))}${line.added ? badge('추가', 'info') : ''}</span>${includes}${line.volumeNudge ? `<span class="cq-nudge"><span>${nudgeText(line)}</span>${nudgeButton(line, 'row')}</span>` : ''}${line.volumeTop ? `<span class="cq-nudge cq-top">${topText(line)}</span>` : ''}</th><td data-label="수량">${quantity}</td><td class="num" data-label="단가">${h(price)}</td><td class="num" data-label="금액">${isNumber ? `<strong>${won(shownAmount)}</strong>${line.volumeAmount < 0 ? `<small class="cq-vcut"><span>수량 할인 ${line.volumeRate}%</span> <b>${cut(line.volumeAmount)}</b></small>` : ''}` : `<span class="s-amount-text">${h(line.amount)}</span>`}</td><td class="s-act">${action}</td></tr>`;
}

function groupMarkup(group, index, sectionIndex) {
  const gid = `g-${sectionIndex}-${index}`;
  return `<div class="cq-group"><div class="cq-group-head"><h4 id="${gid}">${h(group.label)}</h4><span>소계 ${won(group.listSubtotal)}</span></div><div class="s-table-wrap"><table class="s-table" aria-labelledby="${gid}"><thead><tr><th scope="col">서비스</th><th scope="col">수량</th><th scope="col" class="num">단가</th><th scope="col" class="num">금액</th><th scope="col"><span class="s-vh">작업</span></th></tr></thead><tbody>${group.lines.map(lineRow).join('')}</tbody></table></div></div>`;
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
  const upgraded = state.platforms.filter(id => quote.diagnosed[id] && quote.tiers[id] !== quote.diagnosed[id]);
  const lockedPlatforms = Object.entries(quote.tiers).filter(([id, tier]) => !core.isEditableTier(tier) && !quote.empty.some(e => e.owner === id)).map(([id]) => (id === 'COMMON' ? '공통 항목' : labelOf(id)));
  const tierItems = [...state.platforms.filter(id => quote.tiers[id]).map(id => `<li>${h(labelOf(id))} ${badge(quote.tiers[id])}${upgraded.includes(id) ? `<small class="cq-tier-note">진단 ${h(quote.diagnosed[id])}</small>` : ''}</li>`), quote.tiers.COMMON ? `<li>공통 항목 ${badge(quote.tiers.COMMON)}</li>` : ''].join('');
  const hasLines = quote.lines.length > 0, hasCut = quote.discount.total < 0;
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
        ${numberField({id: 'cq-months', key: 'months', value: state.months, min: core.LIMITS.months.min, max: core.LIMITS.months.max, step: core.LIMITS.months.step, unit: '개월', label: '계약 기간', attrs: 'data-top="months"', help: '6개월 단위(6·12·18…)로 바뀌고, 월 정액 항목이 이 숫자를 따라요.'})}
        <div class="s-field s-field-wide"><label class="s-label" for="cq-customer">받는 분 <small>(선택)</small></label><div class="s-textfield"><input id="cq-customer" type="text" maxlength="60" placeholder="회사 또는 브랜드 이름" value="${h(state.customer)}" autocomplete="organization" aria-describedby="cq-customer-help"></div><p class="s-help" id="cq-customer-help">엑셀 견적서의 “수신” 칸에 들어가요.</p></div>
      </section>
      <div class="cq-tier-row"><div><p class="cq-tier-label" id="tier-l">채널별 단계</p><ul class="cq-tier-list" aria-labelledby="tier-l">${tierItems}</ul></div><button type="button" class="s-link" data-go="diagnose" data-key="edit-answers">진단 답변 수정</button></div>
      ${quote.tiers.COMMON ? '<p class="s-help cq-common-help">전략·콘텐츠·시딩 같은 공통 항목은 고른 채널 중 가장 높은 단계를 따라요.</p>' : ''}
      ${compareBanner(quote)}
      ${alerts}${sections}${empty}${removed}${addPanel}${morePanel}
    </div>
    <aside class="s-surface cq-summary" aria-labelledby="sum-h">
      <h3 id="sum-h">견적 요약${hasCut ? ' <span class="cq-basis-tag">정가 기준</span>' : ''}</h3>
      <dl><div><dt>선택한 항목</dt><dd>${quote.lines.length}개</dd></div><div><dt>공급가액 <small>(VAT 별도)</small></dt><dd>${won(quote.listTotals.supply)}</dd></div><div><dt>부가세 <small>10%</small></dt><dd>${won(quote.listTotals.vat)}</dd></div><div class="is-total"><dt>총액 <small>(VAT 포함)</small></dt><dd>${won(quote.listTotals.total)}</dd></div></dl>
      ${hasCut ? `<p class="s-help cq-basis">할인 전 <strong>정가</strong> 금액이에요. 혜택·수량 할인이 들어간 항목이 ${quote.discount.lines.length}개 있어요. ‘견적 세부내용 보기’에서 할인이 적용된 금액을 확인하세요.</p>` : ''}
      ${quote.totals.hasSettlement ? '<p class="s-help">실비·성과 수수료처럼 “별도 정산”인 항목은 합계에 들어 있지 않아요.</p>' : ''}
      <div class="cq-summary-actions"><button type="button" class="s-button s-button-accent s-button-l" data-action="details" data-key="details" aria-haspopup="dialog"${hasLines ? '' : ' disabled'}>견적 세부내용 보기</button><button type="button" class="s-button s-button-outline" data-action="restart" data-key="restart">처음부터 다시</button></div>
      ${hasLines ? '<p class="s-help">엑셀 견적서는 ‘견적 세부내용’ 창에서 내려받을 수 있어요.</p>' : ''}
    </aside>
  </div>`;
}

// ───────── 모든 단계 비교 (큰 버튼 → 가운데 창) ─────────
// 채널마다 Beginner → Master 모든 단계를 같은 기준으로 견줘요 (실제 시트 값). 진단보다 높은 단계는 바로 견적에 적용해 보고 언제든 되돌릴 수 있어요.
// 진단 결과보다 낮은 단계는 참고용이에요 (진단 답변과 어긋나서 적용하지 않아요).
const objectOf = id => `${labelOf(id)}${hasBatchim(SPOKEN[id] || '') ? '을' : '를'}`;
const signed = value => `${value > 0 ? '+' : '−'}${won(Math.abs(value))}`;
const compare = {platform: null, fromJourney: false};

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
  const badges = [o.isNow ? badge('지금 단계', 'positive') : '', o.isDiagnosed && !o.isNow ? badge('진단 결과', 'neutral') : '', isNext ? badge('다음 단계', 'info') : ''].join('');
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
  if (o.isNow && p.now !== p.diagnosed) foot = `<button type="button" class="s-button s-button-outline" data-revert="${p.owner}" data-key="cmp-revert-${p.owner}">진단 결과(${h(p.diagnosed)})로 되돌리기</button>`;
  else if (o.isNow) foot = '<p class="cq-tier-ref">지금 담긴 단계예요</p>';
  else if (o.canApply) foot = `<button type="button" class="s-button ${isNext ? 's-button-accent' : 's-button-outline'}" data-upgrade="${p.owner}:${o.tier}" data-key="cmp-up-${p.owner}-${o.tier}">${h(o.tier)}로 바꿔 보기</button>`;
  else if (o.isDiagnosed) foot = `<button type="button" class="s-button s-button-outline" data-revert="${p.owner}" data-key="cmp-revert-${p.owner}">진단 결과(${h(o.tier)})로 되돌리기</button>`;
  else foot = '<p class="cq-tier-ref">참고용이에요 · 진단 결과보다 낮은 단계예요</p>';
  return `<li class="cq-tier${o.isNow ? ' is-now' : ''}${isNext ? ' is-next' : ''}${!o.canApply && !o.isNow && !o.isDiagnosed ? ' is-ref' : ''}" aria-labelledby="tier-${p.owner}-${o.tier}">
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
    <ul class="cq-tiers" aria-label="${h(plan.label)} 단계별 비교">${plan.options.map(o => tierCard(plan, o)).join('')}</ul>${compare.fromJourney ? '<div class="cq-detail-actions"><button type="button" class="s-button s-button-outline" data-action="journey">← 다음 단계 안내로</button></div>' : ''}</div>`;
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
function sheetLine(l, no, group, first) {
  const numeric = typeof l.unitPrice === 'number';
  const discounted = l.benefitAmount < 0 || l.volumeAmount < 0;
  const price = numeric ? won(l.unitPrice) : h(l.priceText || '단가 확정');
  const listNote = numeric && discounted ? `<small class="cq-dlist">정가 <s>${won(l.listAmount / l.qty)}</s></small>` : '';
  const amount = typeof l.amount === 'number' ? won(l.amount) : h(l.amount);
  const cuts = [];
  if (l.benefitAmount < 0) cuts.push([l.type === 'PACKAGE' ? '패키지 혜택' : '혜택 할인', cut(l.benefitAmount)]);
  if (l.volumeAmount < 0) cuts.push([`수량 할인 ${l.volumeRate}%`, cut(l.volumeAmount)]);
  // 이름과 금액을 따로 묶어 두면 줄이 길 때 “수량 할인 10%” / “−₩1,000,000” 처럼 깔끔하게 나뉘어요.
  const cutNote = cuts.map(([name, value]) => `<small class="cq-dcut"><span>${h(name)}</span> <span>${h(value)}</span></small>`).join('');
  const includes = l.includes?.length
    ? `<div class="cq-dinc"><span class="cq-dinc-h">포함된 서비스 ${l.includes.length}개</span><ul>${l.includes.map(k => `<li>${h(k.title)}${k.quantity > 1 ? ` <b>× ${k.quantity.toLocaleString('en-US')}</b>` : ''}</li>`).join('')}</ul></div>` : '';
  const groupRow = first ? `<tr class="cq-dgroup"><th scope="rowgroup" colspan="8">${h(group.label)}</th></tr>` : '';
  const category = first ? `<td class="cq-dcat" rowspan="${group.lines.length}">${h(group.label)}</td>` : '';
  return `${groupRow}<tr class="cq-dline"><td class="cq-dno" data-label="번호">${no}</td>${category}<th scope="row"><span class="cq-dname">${h(l.title)}</span>${includes}</th><td class="cq-dq" data-label="수량/개월수">${sheetQty(l)}</td><td class="cq-dsym" aria-hidden="true">×</td><td class="cq-dp" data-label="단가">${price}${listNote}</td><td class="cq-dsym" aria-hidden="true">=</td><td class="cq-da" data-label="금액">${amount}${cutNote}</td></tr>`;
}
function growthStoryMarkup() {
  return `<figure class="cq-growth-figure">
      <div class="cq-growth-chart-heading"><span>매출 성장 시나리오</span></div>
      <svg viewBox="0 0 420 140" role="img" aria-label="시간이 지나며 매출이 상승하는 가상의 예시 그래프">
        <defs><linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8e8afa" stop-opacity=".45"/><stop offset="1" stop-color="#8e8afa" stop-opacity="0"/></linearGradient></defs>
        <path d="M8 30H412 M8 70H412 M8 110H412" fill="none" stroke="currentColor" opacity=".16" stroke-dasharray="4 5"/>
        <path d="M10 110 C70 108 96 96 142 94 S205 88 248 68 S337 54 410 16 L410 125 L10 125 Z" fill="url(#growth-fill)"/>
        <path d="M10 110 C70 108 96 96 142 94 S205 88 248 68 S337 54 410 16" fill="none" stroke="#aaa7ff" stroke-width="4" stroke-linecap="round"/>
        <circle cx="10" cy="110" r="5" fill="#fff"/><circle cx="410" cy="16" r="6" fill="#ffb342" stroke="#fff" stroke-width="2"/>
      </svg>
      <div class="cq-growth-axis"><span>Pro · 지금</span><span>Master · 다음 단계</span><span>더 큰 성장</span></div>
      <figcaption>이해를 돕기 위한 예시입니다.</figcaption>
    </figure>`;
}

const journeyPlans = () => state.platforms.map(id => ({id, plan: core.nextTierActions(state, id)})).filter(({plan}) => plan?.current === 'Pro' && plan.next);

function nextStepsMarkup(quote) {
  return `<div class="cq-next-list">${journeyPlans().map(({id, plan}) => {
    const applied = quote.tiers[id] === plan.next;
    return `<div class="cq-next-item"><div><h3>${h(labelOf(id))} <span>${h(plan.current)} → ${h(plan.next)}</span>${applied ? '<small>견적에 적용됨</small>' : ''}</h3><ul>${plan.steps.map(step => `<li><strong>${h(step.text)}</strong><span>${h(step.hint)}</span></li>`).join('')}</ul></div><button type="button" class="s-button s-button-l cq-next-action" ${applied ? 'data-action="show-quote"' : `data-upgrade="${id}:${h(plan.next)}"`}>${applied ? '적용한 Master 견적 보기' : `${h(plan.next)} 견적으로 보기`} ${ICON.arrow}</button></div>`;
  }).join('')}</div>`;
}

function journeyMarkup(quote) {
  return `<div class="cq-modal-panel cq-journey-panel"><header class="cq-modal-head"><div><p class="cq-eyebrow">YOUR NEXT GROWTH</p><h2 id="modal-h" tabindex="-1">우리 브랜드의 다음 성장,<br>Master에서 준비해 볼까요?</h2></div><button type="button" class="s-icon-button" data-close aria-label="닫기">${ICON.close}</button></header>
    <div class="cq-journey"><p class="cq-journey-lead">추가한 서비스와 직접 정한 수량은 그대로,<br class="cq-mobile-break"> 기본 구성만 Master로 바꿔 확인해 보세요.</p>${growthStoryMarkup()}${nextStepsMarkup(quote)}</div>
    <div class="cq-detail-actions"><button type="button" class="s-button s-button-l cq-journey-skip" data-action="show-quote">괜찮아요, 상세 견적 보기 ${ICON.arrow}</button></div></div>`;
}

function detailMarkup(quote) {
  const d = quote.discount, t = quote.totals;
  let no = 0;
  const sections = quote.sections.map(section => {
    const body = section.groups.map(group => group.lines.map((l, i) => sheetLine(l, ++no, group, i === 0)).join('') + `<tr class="cq-dsub"><th scope="row" colspan="7">소계<span class="s-vh"> (${h(group.label)})</span></th><td class="cq-da" data-label="소계">${won(group.subtotal)}</td></tr>`).join('');
    return `<section class="cq-dsec" aria-label="${h(section.title)}"><h3 class="cq-dtitle">${h(section.title)}</h3><div class="cq-dtable-wrap"><table class="cq-dtable"><caption class="s-vh">${h(section.title)} 견적 항목</caption><thead><tr><th scope="col">번호</th><th scope="col">분류</th><th scope="col">항목</th><th scope="col">수량/개월수</th><th aria-hidden="true"></th><th scope="col">단가</th><th aria-hidden="true"></th><th scope="col">금액 <small>(VAT 별도)</small></th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }).join('');
  const info = `<div class="cq-dinfo"><dl aria-label="견적 정보">${infoRows([['수신', state.customer], ['견적명', quote.title], ['견적 날짜', dateText()], ['유효 기간', VALIDITY]])}</dl><dl aria-label="공급자">${infoRows([['사업자등록번호', COMPANY.registration], ['상호명', COMPANY.name], ['대표자', COMPANY.ceo], ['담당자 이메일', COMPANY.email]])}</dl></div>`;
  const band = `<dl class="cq-dband"><div><dt>최종 견적</dt><dd>${Math.round(t.supply).toLocaleString('en-US')}원 (VAT 미포함)</dd></div><div><dt>계약 기간</dt><dd>${quote.months}개월</dd></div></dl>`;
  const pct = d.list > 0 ? Math.round(-d.total / d.list * 100) : 0;
  const save = d.total < 0
    ? `<div class="cq-dsave" role="group" aria-label="혜택 적용 결과"><div class="cq-dsave-row"><span>정가 <small>(VAT 별도)</small></span><s>${won(d.list)}</s></div><div class="cq-dsave-row is-after"><span>혜택 적용 <small>(VAT 별도)</small></span><strong>${won(t.supply)}</strong></div><p class="cq-dsave-cut"><span>혜택·수량 할인</span> <strong>${cut(d.total)}</strong>${pct > 0 ? ` <span>정가보다 ${pct}% 낮아요</span>` : ''}</p></div>`
    : '';
  const discountRows = d.total < 0
    ? `<div><dt>정가 합계</dt><dd>${won(d.list)}</dd></div>${d.benefit < 0 ? `<div class="is-cut"><dt>혜택 할인</dt><dd>${cut(d.benefit)}</dd></div>` : ''}${d.volume < 0 ? `<div class="is-cut"><dt>수량 할인</dt><dd>${cut(d.volume)}</dd></div>` : ''}`
    : '';
  const totals = `<dl class="cq-dtotals">${discountRows}<div class="is-sub"><dt>공급가액 <small>(VAT 별도)</small></dt><dd>${won(t.supply)}</dd></div><div><dt>부가세 (VAT) <small>10%</small></dt><dd>${won(t.vat)}</dd></div><div class="is-total"><dt>총액 <small>(VAT 포함)</small></dt><dd>${won(t.total)}</dd></div></dl>`;
  const nudges = quote.lines.filter(l => l.volumeNext && typeof l.amount === 'number');
  const more = nudges.length ? `<section class="cq-dmore" aria-labelledby="dm-h"><h3 id="dm-h">수량·기간을 늘리면 더 할인돼요</h3><ul>${nudges.map(l => `<li><span>${h(l.title)}: ${l.volumeNudge ? nudgeText(l) : `${l.volumeNext.from.toLocaleString('en-US')}${h(l.unit)} 이상이면 ${l.volumeNext.rate}% 할인`} <span class="cq-hint">(지금 ${l.qty.toLocaleString('en-US')}${h(l.unit)})</span></span>${nudgeButton(l, 'sheet')}</li>`).join('')}</ul></section>` : '';
  const notes = `<section class="cq-dnotes" aria-labelledby="dn-h"><h3 id="dn-h">비고 및 특이사항</h3><div>${quoteNotes(quote).map(n => `<p>${h(n)}</p>`).join('')}</div></section>`;
  const lead = [d.total < 0 ? '정가에서 혜택 할인이 빠진 최종 금액이에요. 빨간 글씨가 할인된 금액이고, 할인된 항목에는 정가와 빠진 금액을 작게 덧붙였어요.' : '엑셀 견적서와 같은 구성이에요.', quote.lines.some(l => l.includes?.length) ? '패키지 아래에는 들어 있는 서비스를 적었어요.' : ''].filter(Boolean).join(' ');
  return `<div class="cq-modal-panel"><header class="cq-modal-head"><div><p class="cq-eyebrow">견적 세부내용</p><h2 id="modal-h" tabindex="-1">견적서</h2></div><button type="button" class="s-icon-button" data-close aria-label="닫기">${ICON.close}</button></header>
    <p class="cq-modal-lead">${lead} 수량은 이 창에서 바로 바꿀 수 있어요.</p>
    ${info}${band}${save}${sections}${totals}${more}${notes}
    <div class="cq-detail-actions"><p class="cq-detail-status" id="dl-status" role="status"></p>${journeyPlans().length ? '<button type="button" class="s-button s-button-outline s-button-l" data-action="journey">← 이전으로</button>' : '<button type="button" class="s-button s-button-outline s-button-l" data-close>닫기</button>'}<button type="button" class="s-button s-button-accent s-button-l" data-action="download" data-key="dl-download">엑셀 내려받기</button></div></div>`;
}

// ───────── 창 (<dialog>) 하나를 두 화면이 나눠 써요 ─────────
let modalEl = null, modalOpener = null;
// 세부내용 창에서 고친 수량을 화면과 견적서에 함께 반영하고, 보던 자리를 그대로 지켜요.
function refreshSheet() {
  render();
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return modalEl?.close();
  showModal(detailMarkup(quote), {narrow: true, keep: true});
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
    if (button.dataset.applyNudge) { applyNudge(button.dataset.applyNudge); return refreshSheet(); }
    // 수량을 입력하던 중에 다른 버튼을 누르면, 입력한 수량을 먼저 반영해요 (엑셀에도 들어가요).
    const typing = modalEl.querySelector('input[data-input]:focus');
    const committed = !!typing && typing.value !== typing.defaultValue;
    if (committed) { updateFromInput(typing); render(); }
    if ('close' in button.dataset) return modalEl.close();
    if (button.dataset.action === 'journey') return openDetails();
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
      const fromJourney = !!button.closest('.cq-journey');
      state = core.setUpgrade(state, id, tier); notice = null; pendingFocus = 'heading';
      if (fromJourney) { render(); return openQuoteSheet(); }
      modalEl.close();
      showToast(`${objectOf(id)} ${tier} 단계로 바꿨어요. 위의 안내에서 언제든 되돌릴 수 있어요.`, true);
      announce(`${labelOf(id)}: ${tier} 단계로 바꿨어요.`);
      return render();
    }
    if (button.dataset.revert) {
      const id = button.dataset.revert;
      state = core.clearUpgrade(state, id); notice = null; pendingFocus = 'heading';
      modalEl.close();
      showToast(`${objectOf(id)} 진단 결과 단계로 되돌렸어요.`);
      announce(`${labelOf(id)}: 진단 결과 단계로 되돌렸어요.`);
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
  const plans = core.tierComparison(catalog, state).filter(plan => core.isEditableTier(plan.diagnosed));
  if (!plans.length) return;
  showModal(compareMarkup(plans), {keep});
}
function openDetails() {
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return;
  if (!journeyPlans().length) return showModal(detailMarkup(quote), {narrow: true});
  showModal(journeyMarkup(quote), {narrow: true});
}
function openQuoteSheet() {
  const quote = core.buildQuote(catalog, state);
  if (!quote.lines.length) return;
  showModal(detailMarkup(quote), {narrow: true});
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
  if (!quote.lines.length) return false;
  const url = URL.createObjectURL(new Blob([buildQuoteXlsx(quote, {customer: state.customer})], {type: XLSX_MIME}));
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
  if (data.applyNudge) { focusKey = `qty-${data.applyNudge.split(':')[1]}-input`; applyNudge(data.applyNudge); return render(); }
  if (data.step) {
    const input = target.closest('.s-numberfield').querySelector('input'), step = Number(input.step) || 1;
    input.value = String(Number(input.value || 0) + Number(data.step) * step);
    return applyInput(input);
  }
  if (data.action === 'compare') { compare.fromJourney = false; openCompare(); modalOpener = target.closest('button')?.dataset.key || modalOpener; return; }
  if (data.action === 'details') { openDetails(); modalOpener = target.closest('button')?.dataset.key || modalOpener; return; }
  if (data.action === 'pick-reset') { Object.assign(pick, {query: '', platform: 'all'}); const q = document.getElementById('pick-q'); if (q) q.value = ''; refreshPick(); return q?.focus(); }
  if (data.action === 'restart') { quoted = false; notice = null; Object.assign(pick, {open: false, query: '', platform: 'all', sort: 'default'}); state = core.newState(); pendingFocus = 'heading'; return render(); }
}
app.addEventListener('click', onClick);
stepsEl.addEventListener('click', onClick);
// 입력 확정으로 버튼이 교체되기 전에 클릭을 받도록, 견적 창은 클릭 안에서 수량을 먼저 반영해요.
app.addEventListener('pointerdown', event => {
  const action = event.target.closest('button')?.dataset.action;
  if (event.button === 0 && (action === 'details' || action === 'compare') && document.activeElement?.matches('input[data-input]')) event.preventDefault();
});

function updateFromInput(input) {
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
