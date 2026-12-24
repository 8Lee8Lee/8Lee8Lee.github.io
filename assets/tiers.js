// 티어별 추천: 스크롤한 만큼 티어 이름을 원통처럼 돌리고, 앞에 온 티어의 설명을 보여 줘요.
import {createPin} from './pin.js';

const section = document.querySelector('.tier-section');
const stage = section.querySelector('.tier-stage');
const wheel = document.getElementById('tier-wheel');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const tall = matchMedia('(min-height: 500px)');
const STEP = 33; // 이름 사이 각도
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = value => value * value * (3 - 2 * value);
let pinned = false, shown = -1, frame = 0, items = [];

const pin = createPin(section, stage);
// 티어마다 잠깐 머물렀다가 다음으로 돌아가요.
const settle = raw => { const step = Math.floor(raw); return step + smooth(clamp((raw - step - .2) / .6)); };

function draw(raw) {
  const count = items.length, position = settle(raw);
  const line = items[0].name.offsetHeight;
  const radius = line / 2 / Math.tan(STEP / 2 * Math.PI / 180) * .96;
  items.forEach(({item, name, detail}, index) => {
    // 처음과 끝에서도 위아래가 비지 않게 이어서 돌려요.
    let away = index - position;
    if (count > 4) away -= Math.round(away / count) * count;
    const angle = away * STEP, turn = angle * Math.PI / 180;
    const on = Math.abs(away) < .5;
    name.style.transform = `perspective(1200px) translate3d(0, ${(Math.sin(turn) * radius).toFixed(2)}px, ${((Math.cos(turn) - 1) * radius).toFixed(2)}px) rotateX(${(-angle).toFixed(2)}deg)`;
    name.style.opacity = (Math.abs(away) < 1 ? 1 - .72 * smooth(Math.abs(away)) : .28 * clamp((2.45 - Math.abs(away)) / 1.2)).toFixed(3);
    name.style.visibility = Math.abs(angle) < 82 ? '' : 'hidden';
    name.style.zIndex = on ? 1 : 0;
    detail.style.setProperty('--side', Math.sign(away) || 1);
    item.classList.toggle('is-on', on);
    detail.inert = !on;
  });
}
function tick() {
  frame = 0;
  if (!pinned || !items.length) return;
  const last = items.length - 1;
  // 첫 티어와 마지막 티어에도 머무는 시간을 줘요.
  const goal = clamp((scrollY - pin.start()) / pin.range() * (last + .7) - .35, 0, last);
  shown = shown < 0 || Math.abs(goal - shown) < .0005 ? goal : shown + (goal - shown) * .16;
  draw(shown);
  if (shown !== goal) frame = requestAnimationFrame(tick);
}
const wake = () => { if (pinned && !frame) frame = requestAnimationFrame(tick); };
function go(index, behavior = 'smooth') {
  scrollTo({top: pin.start() + pin.range() * (index + .35) / (items.length - .3), behavior});
}

function setup() {
  pinned = !calm.matches && tall.matches;
  section.classList.toggle('is-pinned', pinned);
  items = [...wheel.children].map(item => ({item, name: item.querySelector('.tier-name'), detail: item.querySelector('.tier-detail')}));
  shown = -1;
  if (pinned) { pin.place(); wake(); return; }
  pin.release();
  items.forEach(({item, name, detail}) => { name.removeAttribute('style'); detail.removeAttribute('style'); detail.inert = false; item.classList.remove('is-on'); });
}

// 뒤에 있는 이름을 누르면 그 티어로 돌리고, 앞에 있는 이름을 누르면 구성을 열어요.
wheel.addEventListener('click', event => {
  const index = items.findIndex(({name}) => name === event.target.closest('.tier-name'));
  if (!pinned || index < 0 || items[index].item.classList.contains('is-on')) return;
  event.preventDefault();
  go(index);
});
wheel.addEventListener('focusin', event => {
  const index = items.findIndex(({name}) => name === event.target);
  if (pinned && index >= 0 && event.target.matches(':focus-visible') && !items[index].item.classList.contains('is-on')) go(index, 'instant');
});
new MutationObserver(setup).observe(wheel, {childList: true});
addEventListener('scroll', wake, {passive: true});
new ResizeObserver(() => { if (pinned) { pin.place(); wake(); } }).observe(stage);
addEventListener('resize', () => { if (pinned) pin.place(); wake(); });
calm.addEventListener('change', setup);
tall.addEventListener('change', setup);
setup();
