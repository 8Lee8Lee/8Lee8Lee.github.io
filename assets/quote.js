import {SHEET_ID, SHEETS, BILLING_LABELS, buildCatalog, validateCatalog, parseCSV, filterItems, priceSummary, tierMembership, resolveTierId, categoryCode, categoryName, won, escapeHtml as h} from './catalog.js';

const params = new URLSearchParams(location.search);
const state = {category: params.get('category') || '전체', tier: params.get('tier') || 'all', query: params.get('q') || '', view: ['packages', 'tiers'].includes(params.get('view')) ? params.get('view') : 'services'};
const results = document.getElementById('service-results');
const status = document.getElementById('data-status');
const refresh = document.getElementById('refresh-data');
const search = document.getElementById('service-search');
let catalog = null, loading = false, toastTimer;
search.value = state.query;

function saveFilters() {
  const query = new URLSearchParams();
  if (state.category !== '전체') query.set('category', state.category);
  if (state.tier !== 'all') query.set('tier', state.tier);
  if (state.query) query.set('q', state.query);
  if (state.view !== 'services') query.set('view', state.view);
  if (params.has('configPreview')) query.set('configPreview', '1');
  history.replaceState(null, '', location.pathname + (query.size ? `?${query}` : '') + location.hash);
}

function updateStatus(live) {
  if (!catalog) return;
  const date = new Date(catalog.updatedAt).toLocaleString('ko-KR', {timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
  status.textContent = `${live ? '최신 시트' : '저장된 견적'} · ${date}`;
  status.title = `한국 시간 기준 · ${catalog.services.length}개 서비스 / ${catalog.packages.length}개 패키지 / ${catalog.tiers.length}개 티어`;
}

function adoptCatalog(data, live = false) {
  validateCatalog(data);
  catalog = data;
  state.tier = resolveTierId(catalog, state.tier);
  document.getElementById('tier-filter').innerHTML = `<button data-tier="all">모든 티어</button>${catalog.tiers.map(t => `<button data-tier="${h(t.id)}">${h(t.name)}</button>`).join('')}`;
  updateStatus(live);
  render();
}

function renderCategories() {
  const items = filterItems(catalog, {view: state.view});
  // 시트에는 분류가 코드(ST, AMZ…)로 적혀 있어서, 코드로 묶고 화면에는 한글 이름(전략, 아마존…)을 보여 줍니다.
  const keyOf = item => categoryCode(item.category, null);
  const categories = ['전체', ...new Set(items.map(keyOf))];
  if (!categories.includes(categoryCode(state.category, null)) && state.category !== '전체') state.category = '전체';
  else if (state.category !== '전체') state.category = categoryCode(state.category, null);
  document.getElementById('category-list').innerHTML = categories.map(category => {
    const count = category === '전체' ? items.length : items.filter(item => keyOf(item) === category).length;
    return `<button class="category-button ${state.category === category ? 'active' : ''}" data-category="${h(category)}" aria-pressed="${state.category === category}">${h(category === '전체' ? '전체 분야' : categoryName(category))}<span>${count}</span></button>`;
  }).join('');
}

function benefitMarkup(item) {
  return item.discount < 0 ? `<p class="benefit-line">${item.price === null ? '' : `<del>${h(won(item.price))}</del>`}<span>${h(won(-item.discount))} 혜택</span></p>` : '';
}

function tierBadges(item) {
  const tags = catalog.tiers.flatMap(t => {
    const membership = tierMembership(catalog, item.id, t.id);
    return membership.direct || membership.via.length ? [`<span>${h(t.name)}${!membership.direct ? ' · 패키지 포함' : ''}</span>`] : [];
  });
  return `<div class="option-tiers" aria-label="포함 티어">${tags.join('') || '<span>개별 선택 서비스</span>'}</div>`;
}

function componentsMarkup(item) {
  if (item.type !== 'PACKAGE') return '';
  return `<div class="package-contents"><strong>패키지 구성</strong>${item.components.length ? `<ul>${item.components.map(c => {
    const service = catalog.services.find(s => s.id === c.serviceId);
    return `<li><span>${h(service.title)}${c.quantity > 1 ? ` <b>× ${c.quantity}</b>` : ''}</span>${c.discount < 0 ? `<small>${h(won(-c.discount))} 혜택${c.quantity > 1 ? ' / 단위' : ''}</small>` : ''}</li>`;
  }).join('')}</ul>` : '<p class="card-unit-note">구성 세부 항목은 별도 문의해 주세요.</p>'}</div>`;
}

function cardMarkup(item) {
  const price = priceSummary(item);
  const parentPackages = item.type === 'SERVICE' ? catalog.packages.filter(p => p.components.some(c => c.serviceId === item.id)) : [];
  return `<details class="price-card"><summary><div class="card-kicker"><span>${item.type === 'PACKAGE' ? '패키지' : '단일 서비스'}</span><span class="card-category">${h(categoryName(item.category))}</span></div><h3>${h(item.title)}</h3><p class="card-type">${h(BILLING_LABELS[item.billing])}</p>${benefitMarkup(item)}<p class="card-price ${price.kind === 'text' ? 'text-price' : ''}">${h(price.text)}${price.unit ? `<small>${h(price.unit)}</small>` : ''}</p><p class="card-rate-basis">${h(price.note)}</p><div class="details-cta"><span>${item.type === 'PACKAGE' ? `구성 ${item.components.length}개 · ` : ''}자세히 보기</span><span aria-hidden="true">+</span></div></summary><div class="card-details">${item.description ? `<p class="item-description">${h(item.description)}</p>` : ''}${item.minimum ? `<p class="option-condition">최소 단위: ${h(item.minimum)}</p>` : ''}${componentsMarkup(item)}${parentPackages.length ? `<p class="parent-note">포함 패키지: ${parentPackages.map(p => h(p.title)).join(', ')}</p>` : ''}${tierBadges(item)}<p class="card-unit-note">제공 범위와 수량에 따라 최종 견적이 달라질 수 있습니다.</p></div></details>`;
}

function membershipCell(item, tier) {
  const m = tierMembership(catalog, item.id, tier.id);
  const selected = state.tier === tier.id ? ' chosen-tier' : '';
  if (!m.direct && !m.via.length) return `<td class="not-listed${selected}"><span aria-label="미포함">—</span></td>`;
  const direct = m.direct ? `<span>✓ 제공${m.direct > 1 ? ` × ${m.direct}` : ''}</span>` : '';
  const inherited = m.via.length ? `<details class="inherited-detail"><summary>패키지 포함</summary><ul>${m.via.map(p => `<li>${h(p.title)}${p.quantity > 1 ? ` × ${p.quantity}` : ''}</li>`).join('')}</ul></details>` : '';
  return `<td class="included${selected}">${direct}${inherited}</td>`;
}

function comparisonMarkup(items) {
  const sections = [['PACKAGE', '패키지'], ['SERVICE', '단일 서비스']].map(([type, label]) => {
    const list = items.filter(item => item.type === type);
    if (!list.length) return '';
    return `<tbody><tr class="comparison-section"><th colspan="${catalog.tiers.length + 1}" scope="rowgroup">${label}<span>${list.length}개</span></th></tr>${list.map(item => {
      const assignment = catalog.assignments.find(a => a.itemId === item.id);
      const contextItem = {...item, ...assignment};
      const price = priceSummary(contextItem);
      return `<tr><th scope="row"><span>${h(categoryName(item.category))}</span>${h(item.title)}<small>${h(price.text)} ${h(price.unit)}</small>${contextItem.discount < 0 ? `<small class="table-benefit">${h(won(-contextItem.discount))} 혜택 적용</small>` : ''}${item.type === 'PACKAGE' ? `<details class="table-package"><summary>구성 ${item.components.length}개 보기</summary>${componentsMarkup(item)}</details>` : ''}</th>${catalog.tiers.map(tier => membershipCell(item, tier)).join('')}</tr>`;
    }).join('')}</tbody>`;
  }).join('');
  return `<div class="comparison-wrap" tabindex="0" role="region" aria-label="티어별 서비스 비교표, 좌우로 스크롤할 수 있습니다"><table class="comparison-table"><caption class="visually-hidden">패키지와 단일 서비스의 티어별 제공 범위</caption><thead><tr><th scope="col">서비스 / 과금 조건</th>${catalog.tiers.map(t => `<th scope="col" class="${state.tier === t.id ? 'chosen-tier' : ''}">${h(t.name)}</th>`).join('')}</tr></thead>${sections}</table></div><p class="comparison-hint">패키지에 포함된 서비스의 개별 단가는 패키지 금액에 추가 합산하지 않습니다. 실비·성과 수수료·최소 단위는 각 항목의 조건을 확인해 주세요.</p>`;
}

function render() {
  if (!catalog) return;
  renderCategories();
  const items = filterItems(catalog, state);
  results.setAttribute('aria-busy', 'false');
  results.innerHTML = items.length ? state.view === 'tiers' ? comparisonMarkup(items) : items.map(cardMarkup).join('') : '';
  document.getElementById('empty-state').hidden = items.length > 0;
  const labels = {services: '단일 서비스', packages: '패키지', tiers: '티어별 구성'};
  document.getElementById('category-heading').textContent = state.category === '전체' ? labels[state.view] : categoryName(state.category);
  document.getElementById('result-count').textContent = items.length;
  for (const attr of ['tier', 'view']) document.querySelectorAll(`[data-${attr}]`).forEach(button => {
    const selected = button.dataset[attr] === state[attr];
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.getElementById('tier-explainer').hidden = state.view !== 'tiers';
  saveFilters();
}

async function loadLiveSheets() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    // CSV preserves mixed numeric/text prices; Visualization JSON drops minority types.
    const tables = await Promise.all(SHEETS.map(async sheet => {
      const url = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export`);
      url.searchParams.set('format', 'csv'); url.searchParams.set('gid', sheet.gid);
      url.searchParams.set('_', Date.now());
      const response = await fetch(url, {cache: 'no-store', credentials: 'omit', signal: controller.signal});
      if (!response.ok || !response.headers.get('content-type')?.includes('text/csv')) throw Error(`${sheet.name}: 시트 연결 실패`);
      return [sheet.name, parseCSV(await response.text())];
    }));
    return buildCatalog(Object.fromEntries(tables));
  } finally { clearTimeout(timer); controller.abort(); }
}

async function refreshData(initial = false) {
  if (loading) return;
  loading = true; refresh.disabled = true;
  try {
    if (initial) {
      try {
        const response = await fetch('data/catalog.json', {cache: 'no-cache'});
        if (!response.ok) throw Error('저장된 견적 읽기 실패');
        adoptCatalog(await response.json());
      } catch { /* The live source can still succeed. */ }
    }
    adoptCatalog(await loadLiveSheets(), true);
    if (!initial) showToast('시트의 최신 견적을 불러왔어요.');
  } catch (error) {
    console.warn('견적 동기화:', error.message);
    if (catalog) {
      updateStatus(false);
      if (!initial) showToast('시트 연결 또는 데이터 확인이 필요해 저장된 견적을 표시해요.');
    } else {
      results.setAttribute('aria-busy', 'false');
      results.innerHTML = '<div class="loading-state"><p>견적을 불러오지 못했어요. 새로고침 버튼으로 다시 시도해 주세요.</p></div>';
      status.textContent = '견적 연결 대기 중';
    }
  } finally { loading = false; refresh.disabled = false; }
}

function showToast(message) {
  const toast = document.getElementById('toast');
  clearTimeout(toastTimer); toast.textContent = message; toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

document.getElementById('category-list').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (button) { state.category = button.dataset.category; render(); }
});
document.getElementById('tier-filter').addEventListener('click', event => {
  const button = event.target.closest('[data-tier]');
  if (button) { state.tier = button.dataset.tier; render(); }
});
document.querySelector('.view-switch').addEventListener('click', event => {
  const button = event.target.closest('[data-view]');
  if (button) { state.view = button.dataset.view; render(); }
});
search.addEventListener('input', () => { state.query = search.value; render(); });
document.getElementById('reset-filters').addEventListener('click', () => {
  Object.assign(state, {category: '전체', tier: 'all', query: ''}); search.value = ''; render();
});
refresh.addEventListener('click', () => refreshData());
document.getElementById('share-link').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); showToast('현재 조건의 견적 페이지 링크를 복사했어요.'); }
  catch { showToast('브라우저 주소창의 링크를 복사해 주세요.'); }
});
refreshData(true);
