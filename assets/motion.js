// 정글메이커 움직임 레이어 — 보이는 효과만 더하고, 페이지 기능(클릭·계산·데이터)은 건드리지 않아요.
//   · 카드에 마우스를 올리면 살짝 기울고 빛이 따라와요
//   · 큰 버튼은 마우스 쪽으로 살짝 끌려와요
//   · 첫 화면 그림이 마우스를 따라 움직이고, 머리말은 내리면 그림자가 생겨요
//   · 맞춤 견적: 단계·채널이 바뀌면 화면이 밀려 들어오고, 금액이 바뀌면 숫자가 굴러가요
// 움직임 줄이기 설정이면 아무것도 하지 않아요.
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  if (calm.matches) return;

  // ── 머리말 그림자 ──
  const header = document.querySelector('.site-header');
  const onScroll = () => header?.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, {passive: true}); onScroll();

  // ── 카드 기울기 + 빛 ──
  const TILT = '.tier-card, .price-card, .quote-hero-note, .contact-card, .process-summary, .cq-ch-card, .cq-plan-card, .cq-vs-card';
  const MAX = 6;
  let active = null, frame = 0, last = null;
  function apply() {
    frame = 0;
    if (!active || !last) return;
    const r = active.getBoundingClientRect();
    const x = (last.clientX - r.left) / r.width, y = (last.clientY - r.top) / r.height;
    const big = r.width * r.height > 260000; // 큰 카드는 덜 기울여요
    const max = big ? MAX / 3 : MAX;
    active.style.transform = `perspective(1000px) rotateX(${((.5 - y) * max).toFixed(2)}deg) rotateY(${((x - .5) * max).toFixed(2)}deg) translateY(-3px)`;
    active.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    active.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  }
  function leave(el) {
    el.classList.remove('is-tilting');
    el.style.transform = '';
    if (active === el) active = null;
  }
  document.addEventListener('pointerover', e => {
    if (!fine.matches || e.pointerType !== 'mouse') return;
    const el = e.target.closest?.(TILT);
    if (!el || el === active) return;
    if (active) leave(active);
    active = el;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    if (!el.querySelector(':scope > .jm-glare')) { const g = document.createElement('span'); g.className = 'jm-glare'; g.setAttribute('aria-hidden', 'true'); el.append(g); }
    el.classList.add('is-tilting');
  });
  document.addEventListener('pointermove', e => {
    if (!active) return;
    if (!active.isConnected || !active.contains(e.target)) { leave(active); return; }
    last = e; if (!frame) frame = requestAnimationFrame(apply);
  }, {passive: true});
  document.addEventListener('pointerout', e => {
    if (active && !active.contains(e.relatedTarget)) leave(active);
  });
  document.addEventListener('pointerdown', () => { if (active) active.style.transform = ''; }, true);

  // ── 큰 버튼이 마우스 쪽으로 살짝 ──
  const MAGNET = '.hero-cta-button, .jm-pill.is-dark, .contact-email, .cq-cta, .cq-vs-btn';
  document.addEventListener('pointermove', e => {
    if (!fine.matches) return;
    const el = e.target.closest?.(MAGNET);
    document.querySelectorAll('.jm-magnet').forEach(m => { if (m !== el) { m.classList.remove('jm-magnet'); m.style.translate = ''; } });
    if (!el || el.disabled) return;
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    el.classList.add('jm-magnet');
    el.style.translate = `${(dx * 8).toFixed(1)}px ${(dy * 6).toFixed(1)}px`;
  }, {passive: true});

  // ── 첫 화면: 그림이 마우스를 따라 ──
  const hero = document.querySelector('.home-hero');
  if (hero) {
    let hf = 0, he = null;
    hero.addEventListener('pointermove', e => {
      he = e; if (hf) return;
      hf = requestAnimationFrame(() => {
        hf = 0; const r = hero.getBoundingClientRect();
        const x = (he.clientX - r.left) / r.width, y = (he.clientY - r.top) / r.height;
        hero.style.setProperty('--px', (x - .5).toFixed(3)); hero.style.setProperty('--py', (y - .5).toFixed(3));
        hero.style.setProperty('--sx', (x * 100).toFixed(1)); hero.style.setProperty('--sy', (y * 100).toFixed(1));
      });
    }, {passive: true});
    hero.addEventListener('pointerleave', () => { ['--px', '--py'].forEach(v => hero.style.setProperty(v, 0)); hero.style.setProperty('--sx', 50); hero.style.setProperty('--sy', 40); });
  }

  // ── 맞춤 견적: 화면 전환 + 숫자 굴림 ──
  const app = document.getElementById('cq-app');
  if (!app) return;
  const signature = () => {
    const step = document.querySelector('#cq-steps .is-current')?.textContent || '';
    const sub = app.querySelector('.cq-plan-eyebrow')?.textContent || '';
    return `${step}|${sub}`;
  };
  let lastSig = signature();
  const NUM = '.cq-summary dd, .cq-quote-main td.num strong';
  const seen = new Map();
  const keyOf = el => {
    if (el.matches('.cq-summary dd')) return `sum:${el.previousElementSibling?.textContent || ''}`;
    const row = el.closest('tr');
    return `row:${row?.querySelector('[data-line]')?.dataset.line || row?.querySelector('th')?.textContent || ''}`;
  };
  const digits = t => { const d = String(t).replace(/[^0-9]/g, ''); return d ? Number(d) : null; };
  function roll(el, from, to) {
    const node = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null;
    if (!node) return;
    const text = node.nodeValue, start = performance.now(), dur = 520;
    const fmt = v => text.replace(/[\d,]+/, Math.round(v).toLocaleString('en-US'));
    el.classList.remove('jm-bump'); void el.offsetWidth; el.classList.add('jm-bump');
    const tick = now => {
      if (!node.isConnected) return;
      const t = Math.min(1, (now - start) / dur), ease = 1 - Math.pow(1 - t, 3);
      node.nodeValue = t < 1 ? fmt(from + (to - from) * ease) : text;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function scanNumbers(animate) {
    app.querySelectorAll(NUM).forEach(el => {
      const key = keyOf(el), value = digits(el.textContent);
      if (value === null) return;
      const before = seen.get(key);
      seen.set(key, value);
      if (animate && before !== undefined && before !== value) roll(el, before, value);
    });
  }
  scanNumbers(false);
  // 우리 숫자 굴림은 글자(characterData)만 바꿔서, 아래 감시(childList)에는 걸리지 않아요.
  new MutationObserver(() => {
    const sig = signature();
    if (sig !== lastSig) {
      lastSig = sig; seen.clear(); scanNumbers(false);
      app.classList.remove('jm-enter'); void app.offsetWidth; app.classList.add('jm-enter');
      clearTimeout(app._jmEnter); app._jmEnter = setTimeout(() => app.classList.remove('jm-enter'), 900);
      return;
    }
    scanNumbers(true);
  }).observe(app, {childList: true, subtree: true});
})();
