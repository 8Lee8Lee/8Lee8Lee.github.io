// We get results 캐러셀: 스크롤한 만큼 카드가 옆으로 넘어가고, 사진과 조각들이 따라 움직여요.
// 움직임 줄이기 설정이거나 화면이 아주 낮으면 고정하지 않고, 손으로 넘기는 가로 줄로 둬요.
import {createPin} from './pin.js';

const section = document.getElementById('how-to-work');
const track = section?.querySelector('.results-track');
if (track) {
  const slides = [...track.children], last = slides.length - 1;
  const nav = section.querySelector('.results-nav');
  const [prev, next] = nav.querySelectorAll('button');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const tall = matchMedia('(min-height: 600px)');
  const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
  const smooth = value => value * value * (3 - 2 * value);
  let shown = -1, frame = 0, pinned = false;

  section.style.setProperty('--steps', last);
  const stage = section.querySelector('.results-stage');
  const pin = createPin(section, stage);
  // 카드마다 잠깐 머물렀다가 넘어가요.
  const settle = raw => { const step = Math.min(Math.floor(raw), last - 1); return step + smooth(clamp((raw - step - .22) / .56)); };

  function draw(raw) {
    const position = settle(raw);
    section.style.setProperty('--p', position.toFixed(4));
    section.style.setProperty('--done', ((position + 1) / slides.length).toFixed(4));
    slides.forEach((slide, index) => {
      const d = clamp(index - position, -1.2, 1.2), t = clamp(index - raw, -1, 1), away = Math.min(1, Math.abs(d));
      const shownIn = smooth(clamp((.9 - away) / .7));
      slide.style.setProperty('--d', d.toFixed(4));
      slide.style.setProperty('--t', t.toFixed(4));
      slide.style.setProperty('--away', away.toFixed(4));
      slide.style.setProperty('--in', shownIn.toFixed(4));
      slide.classList.toggle('is-on', away < .5);
      const dots = slide.querySelectorAll('.rw-dots i');
      dots.forEach((dot, i) => dot.classList.toggle('is-lit', i < shownIn * dots.length * .7));
    });
    prev.disabled = position < .5;
    next.disabled = position > last - .5;
  }
  function tick() {
    frame = 0;
    if (!pinned) return;
    const goal = clamp((scrollY - pin.start()) / pin.range()) * last;
    shown = shown < 0 || Math.abs(goal - shown) < .0005 ? goal : shown + (goal - shown) * .16;
    draw(shown);
    if (shown !== goal) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (pinned && !frame) frame = requestAnimationFrame(tick); };
  const go = step => {
    const index = clamp(Math.round(shown) + step, 0, last);
    scrollTo({top: pin.start() + pin.range() * index / last, behavior: 'smooth'});
  };

  function setup() {
    pinned = !calm.matches && tall.matches;
    section.classList.toggle('is-pinned', pinned);
    nav.hidden = !pinned;
    track.tabIndex = pinned ? -1 : 0;
    track.scrollLeft = 0;
    shown = -1;
    if (pinned) { pin.place(); wake(); return; }
    pin.release();
    slides.forEach(slide => { slide.removeAttribute('style'); slide.classList.remove('is-on'); slide.querySelectorAll('.rw-dots i').forEach((dot, i) => dot.classList.toggle('is-lit', i < 25)); });
  }

  nav.addEventListener('click', event => { const button = event.target.closest('button'); if (button) go(Number(button.dataset.go)); });
  // 휴대폰에서는 옆으로 밀어도 넘어가요.
  let startX = 0, startY = 0;
  track.addEventListener('touchstart', event => { startX = event.touches[0].clientX; startY = event.touches[0].clientY; }, {passive: true});
  track.addEventListener('touchend', event => {
    const dx = event.changedTouches[0].clientX - startX, dy = event.changedTouches[0].clientY - startY;
    if (pinned && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1);
  }, {passive: true});
  addEventListener('scroll', wake, {passive: true});
  new ResizeObserver(() => { if (pinned) { pin.place(); wake(); } }).observe(stage);
  addEventListener('resize', () => { if (pinned) pin.place(); wake(); });
  calm.addEventListener('change', setup);
  tall.addEventListener('change', setup);
  setup();
}
