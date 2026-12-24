import {safeImageUrl, driveFileId} from './theme-core.js';
import {tierLead, tierText} from './catalog.js';
import {loadLiveTiers} from './catalog-loader.js';

const baseUrl = new URL('../', import.meta.url);
const logoList = document.getElementById('partner-logo-list');
const tierWheel = document.getElementById('tier-wheel');
function resolveHomeUrl(rawUrl, manifest) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (driveFileId(trimmed)) {
    const mapped = manifest?.urls?.[trimmed];
    if (mapped && /^assets\/managed\/[\w.-]+$/.test(mapped)) {
      return new URL(mapped, baseUrl).href;
    }
    return '';
  }
  const safe = safeImageUrl(trimmed);
  return safe ? new URL(safe, baseUrl).href : '';
}

function renderLogos(logos, manifest) {
  if (!logoList || !Array.isArray(logos)) return;
  logoList.replaceChildren();
  logos.forEach(entry => {
    const item = typeof entry === 'string' ? {name: '', url: entry} : entry || {};
    const src = resolveHomeUrl(item.url || '', manifest);
    const box = document.createElement('div');
    box.className = 'logo-band-item';
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = item.name ? `${item.name} 로고` : '협업 채널 로고';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        if (!item.name) { box.remove(); return; }
        const fallback = document.createElement('span');
        fallback.className = 'logo-band-fallback';
        fallback.textContent = item.name;
        box.replaceChildren(fallback);
      }, {once: true});
      box.append(img);
    } else if (item.name) {
      const text = document.createElement('span');
      text.className = 'logo-band-fallback';
      text.textContent = item.name;
      box.append(text);
    }
    logoList.append(box);
  });
}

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
  const [homeRes, manifestRes] = await Promise.allSettled([
    fetch(new URL('data/home-config.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : null)),
    fetch(new URL('data/asset-manifest.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : {})),
  ]);
  const home = homeRes.status === 'fulfilled' && homeRes.value ? homeRes.value : {};
  const manifest = manifestRes.status === 'fulfilled' && manifestRes.value ? manifestRes.value : {};
  renderLogos(home.partnerLogos, manifest);
  renderTiers(home.tierCards);
  // 시트에서 티어 이름·설명을 읽어 오면 그 값으로 바꿔요. 실패하면 기본 문구 그대로 둡니다.
  loadLiveTiers().then(tiers => renderTiers(home.tierCards, tiers)).catch(error => console.warn('티어 정보:', error.message));
}

initHome();
