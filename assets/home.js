import {tierLead, tierText} from './catalog.js';
import {loadLiveTiers} from './catalog-loader.js';

const baseUrl = new URL('../', import.meta.url);
const tierWheel = document.getElementById('tier-wheel');

// 티어: 이름·설명은 시트 [M]TIER 에서 가져옵니다. (시트가 열리기 전/설명이 비어 있을 때는 기본 문구)
// data/home-config.json 의 tierCards 는 글자색(solidColor)만 씁니다 (번째 순서대로).
const DEFAULT_TIERS = ['Master', 'Pro', 'Starter', 'Beginner', 'Option'].map((name, i) => ({id: String(i + 1), name, description: ''}));

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderTiers(cards, tiers = DEFAULT_TIERS) {
  if (!tierWheel) return;
  tierWheel.replaceChildren(...tiers.map((tier, index) => {
    const item = make('li', 'tier-item');
    item.style.setProperty('--ink', cards?.[index]?.solidColor || '#040d23');
    // 누르면 견적 > 티어별 구성에서 그 티어가 선택돼요.
    const href = `estimate.html?view=tiers&tier=${encodeURIComponent(tier.name)}`;
    const name = make('a', 'tier-name', tier.name);
    name.href = href;
    const detail = make('div', 'tier-detail');
    const more = make('a', 'tier-more', '구성 살펴보기');
    more.href = href;
    more.setAttribute('aria-label', `${tier.name} 구성 살펴보기`);
    detail.append(make('h3', '', tierLead(tier.name) || tier.name), make('p', '', tierText(tier.name, tier.description)), more);
    item.append(name, detail);
    return item;
  }));
}

async function initHome() {
  const home = await fetch(new URL('data/home-config.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  renderTiers(home.tierCards);
  // 시트에서 티어 이름·설명을 읽어 오면 그 값으로 바꿔요. 실패하면 기본 문구 그대로 둡니다.
  loadLiveTiers().then(tiers => renderTiers(home.tierCards, tiers)).catch(error => console.warn('티어 정보:', error.message));
}

initHome();
