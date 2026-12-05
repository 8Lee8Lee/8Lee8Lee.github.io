import {SHEET_ID, SHEET_GID, SOURCE_COLUMNS, groupServices, filterGroups, priceSummary, tierStatus, escapeHtml as h, googleResponseToServices} from './catalog.js';

const params = new URLSearchParams(location.search);
const state = {
  category: params.get('category') || '전체',
  tier: /^[1-5]$/.test(params.get('tier')) ? params.get('tier') : 'all',
  query: params.get('q') || '', view: params.get('view') === 'tiers' ? 'tiers' : 'services',
};
const results = document.getElementById('service-results');
const status = document.getElementById('data-status');
const refresh = document.getElementById('refresh-data');
const search = document.getElementById('service-search');
let catalog = null;
let groups = [];
let loading = false;
let toastTimer;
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
  const date = new Date(catalog.updatedAt).toLocaleDateString('ko-KR', {timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'}).replace(/\.\s*/g, '.').replace(/\.$/, '');
  status.textContent = live ? `최신 가격 · ${date}` : `저장된 가격 · ${date}`;
}

function adoptCatalog(data, live = false) {
  if (!Array.isArray(data?.services) || !data.services.length) throw new Error('빈 견적 목록');
  if (data.services.some(s => typeof s.id !== 'string' || !Array.isArray(s.tiers) || !Array.isArray(s.parentIds))) throw new Error('잘못된 견적 데이터');
  catalog = data;
  groups = groupServices(catalog.services);
  if (state.category !== '전체' && !groups.some(g => g.category === state.category)) state.category = '전체';
  updateStatus(live);
  renderCategories();
  render();
}

function renderCategories() {
  const categories = ['전체', ...new Set(groups.map(g => g.category))];
  document.getElementById('category-list').innerHTML = categories.map(category => {
    const count = category === '전체' ? groups.length : groups.filter(g => g.category === category).length;
    return `<button class="category-button ${state.category === category ? 'active' : ''}" data-category="${h(category)}" aria-pressed="${state.category === category}">${h(category === '전체' ? '전체 서비스' : category)}<span>${count}</span></button>`;
  }).join('');
}

function parentDescription(option) {
  return [...new Set(option.parentIds.map(id => catalog.services.find(s => s.id === id || s.group === id)?.title || id))].join(', ');
}

function optionMarkup(option) {
  const price = priceSummary([option]);
  const cleanCondition = option.condition.replace(/[^.]*과금 주기[^.]*\.?\s*/g, '').replace(/확인 필요/g, '별도 확인');
  const tiers = option.tiers.map((value, i) => value ? `<span>Tier ${i + 1}${value === '택1' ? ' · 선택' : ''}</span>` : '').join('');
  return `<div class="option-row"><div class="option-topline"><span class="option-name">${h(option.option || option.billing)}</span><span class="option-price">${h(price.text)}${price.unit ? ` <small>${h(price.unit)}</small>` : ''}</span></div>${option.rateBasis ? `<p class="option-condition">${h(option.rateBasis)} 기준${option.billing === '성과 수수료' ? ' 수수료' : ''}</p>` : ''}${cleanCondition ? `<p class="option-condition">${h(cleanCondition)}</p>` : ''}${option.parentIds.length ? `<p class="parent-note">${h(parentDescription(option))} 계약 범위에 포함됩니다.${option.condition.includes('별도 협의') ? ' 세부 조건은 별도 협의합니다.' : ''}</p>` : ''}<div class="option-tiers" aria-label="해당 티어">${tiers || '<span>적용 범위 별도 확인</span>'}</div></div>`;
}

function cardMarkup(group) {
  const price = priceSummary(group.options);
  const billings = [...new Set(group.options.map(o => o.billing))].join(' / ');
  const selectedNote = state.tier !== 'all' ? `Tier ${state.tier} · ${tierStatus(group.options, Number(state.tier))}` : group.options.length > 1 ? `${group.options.length}개 옵션` : '과금 조건 확인';
  return `<details class="price-card"><summary><div class="card-kicker"><span>${h(group.id.split(':')[0])}</span><span class="card-category">${h(group.category)}</span></div><h3>${h(group.title)}</h3><p class="card-type">${h(billings)}</p><p class="card-price ${price.kind === 'text' ? 'text-price' : ''}">${h(price.text)}${price.unit ? `<small>${h(price.unit)}</small>` : ''}</p><p class="card-rate-basis">${h(price.note)}</p><div class="details-cta"><span>${h(selectedNote)} · 자세히 보기</span><span aria-hidden="true">+</span></div></summary><div class="card-details">${group.options.map(optionMarkup).join('')}<p class="card-unit-note">제공 범위와 수량에 따라 최종 견적이 달라질 수 있습니다.</p></div></details>`;
}

function comparisonMarkup(list) {
  return `<div class="comparison-wrap" tabindex="0" role="region" aria-label="티어별 서비스 비교표, 좌우로 스크롤할 수 있습니다"><table class="comparison-table"><caption class="visually-hidden">티어별 서비스 제공 범위와 항목별 견적</caption><thead><tr><th scope="col">서비스 / 과금 조건</th>${[1, 2, 3, 4, 5].map(t => `<th scope="col" class="${state.tier === String(t) ? 'chosen-tier' : ''}">Tier ${t}</th>`).join('')}</tr></thead><tbody>${list.map(group => {
    const price = priceSummary(groups.find(original => original.id === group.id).options);
    return `<tr><th scope="row"><span>${h(group.category)}</span>${h(group.title)}<small>${h(price.text)} ${h(price.unit)}</small></th>${[1, 2, 3, 4, 5].map(t => {
      // Compare the full group, even when the list is filtered by one tier.
      const original = groups.find(g => g.id === group.id);
      const value = tierStatus(original.options, t);
      return `<td class="${value === '제공' ? 'included' : value === '선택' ? 'choice' : 'not-listed'} ${state.tier === String(t) ? 'chosen-tier' : ''}">${value === '제공' ? '✓ 제공' : value === '선택' ? '선택' : '<span aria-label="배치 없음">—</span>'}</td>`;
    }).join('')}</tr>`;
  }).join('')}</tbody></table></div><p class="comparison-hint">모바일에서는 표를 좌우로 밀어 전체 티어를 확인할 수 있습니다. 티어의 제공 범위와 서비스 금액은 별개입니다.</p>`;
}

function render() {
  if (!catalog) return;
  const list = filterGroups(groups, state);
  results.setAttribute('aria-busy', 'false');
  results.innerHTML = list.length ? state.view === 'tiers' ? comparisonMarkup(list) : list.map(cardMarkup).join('') : '';
  document.getElementById('empty-state').hidden = list.length > 0;
  document.getElementById('category-heading').textContent = state.category === '전체' ? '전체 서비스' : state.category;
  document.getElementById('result-count').textContent = `${list.length}`;
  document.querySelectorAll('[data-category]').forEach(button => {
    const active = button.dataset.category === state.category;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-tier]').forEach(button => {
    const active = button.dataset.tier === state.tier;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-view]').forEach(button => {
    const active = button.dataset.view === state.view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.getElementById('tier-explainer').hidden = state.view !== 'tiers';
  saveFilters();
}

function loadLiveSheet() {
  return new Promise((resolve, reject) => {
    const callback = `jmPrices_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const url = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq`);
    url.searchParams.set('gid', SHEET_GID);
    url.searchParams.set('range', 'A4:T1000');
    url.searchParams.set('headers', '1');
    url.searchParams.set('tq', `select ${SOURCE_COLUMNS}`);
    url.searchParams.set('tqx', `out:json;responseHandler:${callback}`);
    const script = document.createElement('script');
    script.src = url.href;
    script.referrerPolicy = 'no-referrer';
    const cleanup = () => {
      clearTimeout(timer);
      script.remove();
      // A response arriving after the timeout must not trigger an undefined callback.
      window[callback] = () => {};
      setTimeout(() => { delete window[callback]; }, 60000);
    };
    const timer = setTimeout(() => { cleanup(); reject(new Error('시트 응답 시간 초과')); }, 10000);
    window[callback] = response => {
      cleanup();
      try {
        resolve({version: 1, updatedAt: new Date().toISOString(), services: googleResponseToServices(response)});
      } catch (error) { reject(error); }
    };
    script.onerror = () => { cleanup(); reject(new Error('시트 연결 실패')); };
    document.head.append(script);
  });
}

async function refreshData(initial = false) {
  if (loading) return;
  loading = true;
  refresh.disabled = true;
  try {
    if (initial) {
      try {
        const response = await fetch('data/catalog.json', {cache: 'no-cache'});
        if (!response.ok) throw new Error('저장된 견적 읽기 실패');
        adoptCatalog(await response.json());
      } catch { /* A live sheet can still load if a snapshot is unavailable. */ }
    }
    adoptCatalog(await loadLiveSheet(), true);
    if (!initial) showToast('최신 견적을 불러왔어요.');
  } catch {
    if (catalog) {
      updateStatus(false);
      if (!initial) showToast('최신 가격 연결이 지연되어 저장된 가격을 표시해요.');
    } else {
      results.setAttribute('aria-busy', 'false');
      results.innerHTML = '<div class="loading-state"><p>가격을 불러오지 못했어요. 위의 새로고침 버튼으로 다시 시도해 주세요.</p></div>';
      status.textContent = '가격 연결 대기 중';
    }
  } finally {
    loading = false;
    refresh.disabled = false;
  }
}

function showToast(text) {
  const toast = document.getElementById('toast');
  clearTimeout(toastTimer);
  toast.textContent = text;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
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
  Object.assign(state, {category: '전체', tier: 'all', query: ''});
  search.value = '';
  render();
});
refresh.addEventListener('click', () => refreshData());
document.getElementById('share-link').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); showToast('현재 조건의 견적 페이지 링크를 복사했어요.'); }
  catch { showToast('브라우저 주소창의 링크를 복사해 주세요.'); }
});
refreshData(true);
