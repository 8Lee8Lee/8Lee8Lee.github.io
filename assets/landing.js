// 홈 첫 화면의 움직임: 흐르는 채널 로고, 스크롤로 밝아지는 문장, 화면 색을 따라가는 머리말.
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

const header = document.querySelector('.site-header');
const zones = [...document.querySelectorAll('[data-header]')];
let frame = 0;
function update() {
  frame = 0;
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
const wake = () => { if (!frame) frame = requestAnimationFrame(update); };
addEventListener('scroll', wake, {passive: true});
addEventListener('resize', wake);
update();
