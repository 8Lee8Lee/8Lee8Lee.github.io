import {safeImageUrl, driveFileId} from './theme-core.js';
import {tierLead, tierText} from './catalog.js';
import {loadLiveTiers} from './catalog-loader.js';

const baseUrl = new URL('../', import.meta.url);
const logoList = document.getElementById('partner-logo-list');
const tierTrack = document.getElementById('tier-track');
const tierPrev = document.getElementById('tier-prev');
const tierNext = document.getElementById('tier-next');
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

// 티어 카드: 이름·설명은 시트 [M]TIER 에서 가져옵니다. (시트가 열리기 전/설명이 비어 있을 때는 기본 문구)
// data/home-config.json 의 tierCards 는 카드 이미지·배경색만 씁니다 (번째 순서대로).
const DEFAULT_TIERS = ['Master', 'Pro', 'Starter', 'Beginner', 'Option'].map((name, i) => ({id: String(i + 1), name, description: ''}));

function renderTiers(cards, manifest, tiers = DEFAULT_TIERS) {
  if (!tierTrack) return;
  tierTrack.replaceChildren();
  tiers.forEach((tier, index) => {
    const card = (Array.isArray(cards) && cards[index]) || {};
    const link = document.createElement('a');
    link.className = 'tier-card';
    link.dataset.tier = tier.name;
    // 카드를 누르면 견적 > 티어별 구성에서 그 티어가 선택돼요.
    link.href = `estimate.html?view=tiers&tier=${encodeURIComponent(tier.name)}`;

    const media = document.createElement('div');
    media.className = 'tier-media';
    media.style.backgroundColor = card.solidColor || '#040d23';

    const src = resolveHomeUrl(card.imageUrl || '', manifest);
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = card.alt || `${tier.name} 이미지`;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      media.append(img);
    } else {
      const mark = document.createElement('span');
      mark.className = 'tier-solid-badge';
      mark.textContent = tier.name.toUpperCase();
      media.append(mark);
    }

    const body = document.createElement('div');
    body.className = 'tier-body';

    const pill = document.createElement('span');
    pill.className = 'tier-pill';
    pill.textContent = tier.name;

    const title = document.createElement('h3');
    title.textContent = tierLead(tier.name) || tier.name;

    const summary = document.createElement('p');
    summary.textContent = tierText(tier.name, tier.description);

    const more = document.createElement('span');
    more.className = 'tier-card-more';
    more.textContent = '구성 살펴보기 →';
    body.append(pill, title, summary, more);
    link.append(media, body);
    tierTrack.append(link);
  });
  updateTierButtons();
}

function updateTierButtons() {
  if (!tierTrack || !tierPrev || !tierNext) return;
  const maxScroll = Math.max(0, tierTrack.scrollWidth - tierTrack.clientWidth - 2);
  tierPrev.disabled = tierTrack.scrollLeft <= 2;
  tierNext.disabled = tierTrack.scrollLeft >= maxScroll;
}

// 이벤트는 한 번만 연결해요 (카드를 다시 그려도 중복되지 않게).
function setupTierNav() {
  if (!tierTrack) return;
  tierTrack.addEventListener('scroll', updateTierButtons, {passive: true});
  window.addEventListener('resize', updateTierButtons);
  const stepAmount = () => Math.max(260, tierTrack.clientWidth * 0.7);
  tierPrev?.addEventListener('click', () => tierTrack.scrollBy({left: -stepAmount(), behavior: 'smooth'}));
  tierNext?.addEventListener('click', () => tierTrack.scrollBy({left: stepAmount(), behavior: 'smooth'}));
}

async function initHome() {
  const [homeRes, manifestRes] = await Promise.allSettled([
    fetch(new URL('data/home-config.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : null)),
    fetch(new URL('data/asset-manifest.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : {})),
  ]);
  const home = homeRes.status === 'fulfilled' && homeRes.value ? homeRes.value : {};
  const manifest = manifestRes.status === 'fulfilled' && manifestRes.value ? manifestRes.value : {};
  renderLogos(home.partnerLogos, manifest);
  setupTierNav();
  renderTiers(home.tierCards, manifest);
  // 시트에서 티어 이름·설명을 읽어 오면 카드를 그 값으로 바꿔요. 실패하면 기본 문구 그대로 둡니다.
  loadLiveTiers().then(tiers => renderTiers(home.tierCards, manifest, tiers)).catch(error => console.warn('티어 정보:', error.message));
}

initHome();
