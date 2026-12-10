import {safeImageUrl, driveFileId} from './theme-core.js';

const baseUrl = new URL('../', import.meta.url);
const heroTrack = document.getElementById('hero-track');
const heroControls = document.getElementById('hero-controls');
const heroDots = document.getElementById('hero-dots');
const heroCounter = document.getElementById('hero-counter');
const logoList = document.getElementById('partner-logo-list');
const tierTrack = document.getElementById('tier-track');
const tierPrev = document.getElementById('tier-prev');
const tierNext = document.getElementById('tier-next');
const toast = document.getElementById('home-toast');
let toastTimer;

function showToast(message) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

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

function renderHero(slides, manifest) {
  if (!heroTrack) return;
  const items = Array.isArray(slides) && slides.length ? slides : [{}];
  const isMobile = window.matchMedia('(max-width: 767px)').matches;
  const normalized = items.map(item => (typeof item === 'string' ? {url: item} : item || {}));
  const defaultCopy = {
    eyebrow: normalized[0]?.eyebrow || 'NORTH AMERICA GROWTH PARTNER',
    title: normalized[0]?.title || '브랜드의 다음 무대,\n북미 시장에서.',
    description:
      normalized[0]?.description ||
      '진출 전략부터 아마존·Shopify·TikTok Shop 운영, 콘텐츠와 광고까지.\n우리 브랜드 단계에 맞는 실행 범위와 견적을 먼저 확인해 보세요.',
  };

  heroTrack.replaceChildren();
  normalized.forEach((slide, index) => {
    const article = document.createElement('article');
    const desktopSrc = resolveHomeUrl(slide.url || '', manifest);
    const mobileSrc = resolveHomeUrl(slide.mobileUrl || '', manifest);
    const chosenSrc = (isMobile && mobileSrc) || desktopSrc;

    article.className = `hero-slide ${chosenSrc ? 'has-image' : 'is-solid'}`;
    article.setAttribute('aria-label', `${index + 1} / ${normalized.length}`);

    if (chosenSrc) {
      const img = document.createElement('img');
      img.className = 'hero-slide-media';
      img.src = chosenSrc;
      img.alt = slide.alt || '정글메이커 메인 배너 이미지';
      img.referrerPolicy = 'no-referrer';
      img.loading = index === 0 ? 'eager' : 'lazy';
      article.append(img);
    }

    const content = document.createElement('div');
    content.className = 'wrap hero-slide-content';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'home-eyebrow';
    eyebrow.textContent = slide.eyebrow || defaultCopy.eyebrow;

    const headingTag = index === 0 ? 'h1' : 'h2';
    const heading = document.createElement(headingTag);
    heading.textContent = slide.title || defaultCopy.title;
    if (headingTag === 'h2') {
      heading.style.fontSize = 'clamp(34px, 4.1vw, 54px)';
      heading.style.fontWeight = '800';
      heading.style.lineHeight = '1.24';
      heading.style.letterSpacing = '-0.03em';
      heading.style.color = '#ffffff';
      heading.style.whiteSpace = 'pre-line';
    }

    const desc = document.createElement('p');
    desc.textContent = slide.description || defaultCopy.description;

    const ctaRow = document.createElement('div');
    ctaRow.className = 'hero-cta-row';
    ctaRow.append(...heroButtons());

    content.append(eyebrow, heading, desc, ctaRow);
    article.append(content);
    heroTrack.append(article);
  });

  if (heroControls && heroDots && heroCounter) {
    heroControls.hidden = normalized.length <= 1;
    heroDots.replaceChildren();
    normalized.forEach((_, index) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `hero-dot ${index === 0 ? 'active' : ''}`;
      dot.setAttribute('aria-label', `${index + 1}번째 배너 보기`);
      dot.addEventListener('click', () => {
        heroTrack.scrollTo({left: heroTrack.clientWidth * index, behavior: 'smooth'});
      });
      heroDots.append(dot);
    });
    const syncHeroState = () => {
      const width = Math.max(heroTrack.clientWidth, 1);
      const current = Math.min(normalized.length - 1, Math.max(0, Math.round(heroTrack.scrollLeft / width)));
      heroCounter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(normalized.length).padStart(2, '0')}`;
      heroDots.querySelectorAll('.hero-dot').forEach((d, idx) => d.classList.toggle('active', idx === current));
    };
    syncHeroState();
    heroTrack.addEventListener('scroll', syncHeroState, {passive: true});
    document.getElementById('hero-prev')?.addEventListener('click', () => {
      const width = Math.max(heroTrack.clientWidth, 1);
      const current = Math.round(heroTrack.scrollLeft / width);
      const nextIndex = current <= 0 ? normalized.length - 1 : current - 1;
      heroTrack.scrollTo({left: width * nextIndex, behavior: 'smooth'});
    });
    document.getElementById('hero-next')?.addEventListener('click', () => {
      const width = Math.max(heroTrack.clientWidth, 1);
      const current = Math.round(heroTrack.scrollLeft / width);
      const nextIndex = current >= normalized.length - 1 ? 0 : current + 1;
      heroTrack.scrollTo({left: width * nextIndex, behavior: 'smooth'});
    });
  }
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

// Two entry points: 맞춤 견적 받기 (question flow, custom-quote.html) and 전체 견적 보기 (estimate.html).
function heroButtons() {
  const custom = document.createElement('a');
  custom.className = 'hero-cta-button';
  custom.href = 'custom-quote.html';
  custom.innerHTML = '맞춤 견적 받기 <span aria-hidden="true">↗</span>';
  const all = document.createElement('a');
  all.className = 'hero-cta-button is-secondary';
  all.href = 'estimate.html';
  all.innerHTML = '전체 견적 보기 <span aria-hidden="true">→</span>';
  return [custom, all];
}

function renderTiers(cards, manifest) {
  if (!tierTrack || !Array.isArray(cards)) return;
  tierTrack.replaceChildren();
  cards.forEach((card, index) => {
    // Tier N card opens 견적 > 티어별 구성 with the Nth tier selected (1 = Master, 2 = Pro, ...).
    const order = Number(card.tier) || index + 1;
    const button = document.createElement('a');
    button.className = 'tier-card';
    button.dataset.tier = String(order);
    button.href = `estimate.html?view=tiers&tier=${order}`;

    const media = document.createElement('div');
    media.className = 'tier-media';
    media.style.backgroundColor = card.solidColor || '#040d23';

    const src = resolveHomeUrl(card.imageUrl || '', manifest);
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = card.alt || `${card.label || `Tier ${index + 1}`} 이미지`;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      media.append(img);
    } else {
      const mark = document.createElement('span');
      mark.className = 'tier-solid-badge';
      mark.textContent = card.label || `Tier ${index + 1}`;
      media.append(mark);
    }

    const body = document.createElement('div');
    body.className = 'tier-body';

    const pill = document.createElement('span');
    pill.className = 'tier-pill';
    pill.textContent = card.label || `Tier ${index + 1}`;

    const title = document.createElement('h3');
    title.textContent = card.title || '';

    const summary = document.createElement('p');
    summary.textContent = card.summary || '';

    body.append(pill, title, summary);
    button.append(media, body);
    tierTrack.append(button);
  });

  const updateTierButtons = () => {
    if (!tierPrev || !tierNext) return;
    const maxScroll = Math.max(0, tierTrack.scrollWidth - tierTrack.clientWidth - 2);
    tierPrev.disabled = tierTrack.scrollLeft <= 2;
    tierNext.disabled = tierTrack.scrollLeft >= maxScroll;
  };
  updateTierButtons();
  tierTrack.addEventListener('scroll', updateTierButtons, {passive: true});
  window.addEventListener('resize', updateTierButtons);

  const stepAmount = () => Math.max(260, tierTrack.clientWidth * 0.7);
  tierPrev?.addEventListener('click', () => tierTrack.scrollBy({left: -stepAmount(), behavior: 'smooth'}));
  tierNext?.addEventListener('click', () => tierTrack.scrollBy({left: stepAmount(), behavior: 'smooth'}));
}

function setupContactForm() {
  const form = document.getElementById('contact-form');
  const statusEl = document.getElementById('contact-status');
  if (!form || !statusEl) return;
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    statusEl.hidden = false;
    statusEl.textContent = '구글 시트 문의 저장 기능은 다음 단계에서 연동될 예정입니다.';
    showToast('문의 접수 연동은 다음 단계에서 연결합니다.');
  });
}

async function initHome() {
  setupContactForm();
  const [homeRes, manifestRes] = await Promise.allSettled([
    fetch(new URL('data/home-config.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : null)),
    fetch(new URL('data/asset-manifest.json', baseUrl), {cache: 'no-cache'}).then(r => (r.ok ? r.json() : {})),
  ]);
  const home = homeRes.status === 'fulfilled' && homeRes.value ? homeRes.value : {};
  const manifest = manifestRes.status === 'fulfilled' && manifestRes.value ? manifestRes.value : {};
  renderHero(home.heroImages, manifest);
  renderLogos(home.partnerLogos, manifest);
  renderTiers(home.tierCards, manifest);
}

initHome();
