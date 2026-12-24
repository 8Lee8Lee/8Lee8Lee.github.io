// 홈 첫 화면의 움직임: 견적 두 장 캐러셀과 핸드폰, 흐르는 채널 로고, 스크롤로 밝아지는 문장, 화면 색을 따라가는 머리말.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ── 채널 로고: home.js 가 로고를 채우면 화면보다 길어지게 복사해서 끊김 없이 흘려요 ──
const list = document.getElementById('partner-logo-list');
const logos = list?.closest('.landing-logos');
if (logos) {
  const fill = () => {
    logos.querySelectorAll('[data-copy]').forEach(copy => copy.remove());
    logos.classList.remove('is-rolling');
    const width = list.offsetWidth;
    if (!list.children.length || width < 80 || calm.matches) return;
    const sets = Math.ceil(Math.max(innerWidth, 2560) / width) + 1;
    for (let i = 1; i < sets; i++) {
      const copy = list.cloneNode(true);
      copy.removeAttribute('id'); copy.dataset.copy = ''; copy.setAttribute('aria-hidden', 'true');
      copy.querySelectorAll('img').forEach(img => { img.alt = ''; img.loading = 'eager'; });
      list.parentElement.append(copy);
    }
    logos.style.setProperty('--sets', sets);
    logos.classList.add('is-rolling');
  };
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(fill, 60); };
  new MutationObserver(later).observe(list, {childList: true});
  list.addEventListener('load', later, true);
  calm.addEventListener('change', later);
  later();
}

// ── 문장: 단어마다 나눠 두고 스크롤한 만큼 차례로 밝혀요 ──
const text = document.querySelector('.statement-text');
if (text) text.innerHTML = text.textContent.trim().split(/\s+/).map(word => `<span>${word}</span>`).join(' ');
const words = [...(text?.children || [])];

// ── 첫 화면: 스크롤에는 핸드폰만 반응하고, 옆으로 드래그하거나 점을 누르면 글만 바뀌어요 ──
const header = document.querySelector('.site-header');
const landing = document.querySelector('.landing');
const track = landing.querySelector('.landing-track');
const copies = [...landing.querySelectorAll('.landing-copy')];
const tabs = [...landing.querySelectorAll('.landing-tabs button')];
const feed = document.getElementById('landing-feed');
const roomy = matchMedia('(min-height: 500px)');
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = value => value * value * (3 - 2 * value);
const between = (value, from, to) => smooth(clamp((value - from) / (to - from)));
const PHONE_IN = .33, FEED_END = .92, TURN = 700;
let pinned = false, shown = -1, place = 0, turning = 0;

function setPage(p) {
  place = p;
  landing.style.setProperty('--p', p.toFixed(4));
  tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(index === Math.round(p))));
  copies.forEach((copy, index) => { copy.inert = index !== Math.round(p); });
}
const travel = () => Math.max(1, landing.offsetHeight - innerHeight + header.offsetHeight);
const start = () => landing.getBoundingClientRect().top + scrollY - header.offsetHeight;

function drawLanding() {
  const goal = clamp((scrollY - start()) / travel());
  shown = shown < 0 || Math.abs(goal - shown) < .0004 ? goal : shown + (goal - shown) * .16;
  // 처음에는 핸드폰 윗부분만 살짝 보여요.
  landing.style.setProperty('--in', (.12 + .88 * between(shown, 0, PHONE_IN)).toFixed(4));
  const moves = Math.max(0, feed.children.length - 1);
  const raw = clamp((shown - PHONE_IN) / (FEED_END - PHONE_IN)) * moves, step = Math.min(Math.floor(raw), Math.max(0, moves - 1));
  landing.style.setProperty('--feed', (step + between(raw - step, .3, .8)).toFixed(4));
  return shown !== goal;
}
function goTo(index) {
  cancelAnimationFrame(turning);
  if (calm.matches) { setPage(index); return; }
  const from = place, began = performance.now();
  const turn = now => {
    const t = clamp((now - began) / TURN);
    setPage(from + (index - from) * (1 - (1 - t) ** 4));
    if (t < 1) turning = requestAnimationFrame(turn);
  };
  turning = requestAnimationFrame(turn);
}
function setupLanding() {
  pinned = !calm.matches && roomy.matches;
  landing.classList.toggle('is-pinned', pinned);
  shown = -1;
  ['--in', '--feed'].forEach(name => landing.style.removeProperty(name));
}
tabs.forEach((tab, index) => tab.addEventListener('click', () => goTo(index)));

// 드래그: 마우스와 손가락 모두, 끄는 만큼 글이 따라오다가 놓으면 가까운 쪽으로 넘어가요.
let drag = null, dragged = false;
track.addEventListener('dragstart', event => event.preventDefault());
track.addEventListener('pointerdown', event => {
  dragged = false;
  if (event.isPrimary && event.button === 0) drag = {id: event.pointerId, x: event.clientX, y: event.clientY, from: 0, on: false};
});
track.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x;
  if (!drag.on) {
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return;
    cancelAnimationFrame(turning);
    Object.assign(drag, {on: true, x: event.clientX, from: place, page: Math.round(place)});
    dragged = true;
    track.setPointerCapture(drag.id);
    track.classList.add('is-dragging');
    return;
  }
  setPage(clamp(drag.from - dx / Math.min(520, innerWidth * .8)));
});
function drop(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const {on, page} = drag;
  drag = null;
  track.classList.remove('is-dragging');
  if (!on) return;
  const moved = place - page;
  goTo(Math.abs(moved) > .12 ? clamp(page + Math.sign(moved)) : page);
}
track.addEventListener('pointerup', drop);
track.addEventListener('pointercancel', drop);
// 끌고 나서 놓은 자리의 링크가 눌리지 않게 해요.
track.addEventListener('click', event => { if (dragged) { event.preventDefault(); event.stopPropagation(); dragged = false; } }, true);
// 트랙패드로 옆으로 밀기
track.addEventListener('wheel', event => {
  if (Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.4) return;
  event.preventDefault();
  if (Math.abs(event.deltaX) > 12 && Math.round(place) !== Number(event.deltaX > 0)) goTo(Number(event.deltaX > 0));
}, {passive: false});

const zones = [...document.querySelectorAll('[data-header]')];
let frame = 0;
function wake() { if (!frame) frame = requestAnimationFrame(update); }
function update() {
  frame = 0;
  if (pinned && drawLanding()) wake();
  const line = header.offsetHeight / 2;
  const zone = zones.find(item => { const box = item.getBoundingClientRect(); return box.height && box.top <= line + 40 && box.bottom > line; });
  if (zone) header.dataset.on = zone.dataset.header; else delete header.dataset.on;
  if (!words.length || calm.matches) return;
  const box = text.getBoundingClientRect();
  const progress = (innerHeight * .85 - box.top) / (innerHeight * .4 + box.height);
  words.forEach((word, index) => {
    const lit = Math.min(1, Math.max(0, progress * (words.length + 2) - index));
    word.style.setProperty('--lit', lit.toFixed(3));
  });
}
addEventListener('scroll', wake, {passive: true});
addEventListener('resize', wake);
[calm, roomy].forEach(query => query.addEventListener('change', () => { setupLanding(); wake(); }));
setupLanding();
update();
