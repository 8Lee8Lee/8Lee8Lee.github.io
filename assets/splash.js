// 스플래시. 첫 그림이 그려지기 전에 켜야 해서 <head> 에서 바로 실행해요.
//   · 브라우저 탭마다 처음 들어올 때와 새로고침할 때만 나와요. 견적 페이지에서 돌아올 때는 나오지 않아요.
//   · 누르거나, 키를 누르거나, 스크롤하면 바로 건너뛰어요.
//   · 움직임 줄이기 설정이나 #구역 링크로 들어온 경우에는 보여 주지 않아요.
(() => {
  const AMERICA = 680, PAID = 1360, HOLD = 1540; // 두 번째·세 번째 장면이 시작하는 시각, 마지막 장면을 보여 주는 시간(ms)
  const OUT = 800, WAIT = 2000; // 걷히는 시간, 달러 이미지를 더 기다리는 시간
  const COLS = 6, FRAMES = 30, SIZE = 600, SPIN = 1150; // dollar.webp: 가로 6칸, 모두 30장
  const root = document.documentElement;

  let seen = false;
  try { seen = sessionStorage.getItem('jm-splash') === '1'; sessionStorage.setItem('jm-splash', '1'); } catch { /* 저장소가 막혀 있으면 매번 보여 줘요 */ }
  const reload = performance.getEntriesByType?.('navigation')[0]?.type === 'reload';
  if ((seen && !reload) || location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  root.classList.add('is-splash');
  const timers = [];
  let state = 'waiting', frame = 0;
  const later = (run, ms) => timers.push(setTimeout(run, ms));
  const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'];

  function end() {
    state = 'done';
    cancelAnimationFrame(frame);
    root.classList.remove('is-splash', 'is-splash-out');
    document.querySelector('.splash')?.remove();
  }
  function leave() {
    if (state === 'leaving' || state === 'done') return;
    timers.forEach(clearTimeout);
    events.forEach(name => removeEventListener(name, leave));
    if (state === 'waiting') { end(); return; }
    state = 'leaving';
    root.classList.add('is-splash-out', 'is-splashed');
    root.classList.remove('is-splash');
    setTimeout(end, OUT);
  }
  events.forEach(name => addEventListener(name, leave, {passive: true}));

  const sheet = new Image();
  sheet.src = new URL('splash/dollar.webp', document.currentScript.src).href;
  const parsed = new Promise(done => document.addEventListener('DOMContentLoaded', done, {once: true}));

  function spin(canvas) {
    const pen = canvas.getContext('2d');
    const began = performance.now();
    let drawn = -1;
    const draw = now => {
      const index = Math.min(FRAMES - 1, Math.max(0, Math.floor((now - began) / SPIN * FRAMES)));
      if (index !== drawn) {
        drawn = index;
        pen.clearRect(0, 0, SIZE, SIZE);
        pen.drawImage(sheet, index % COLS * SIZE, Math.floor(index / COLS) * SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
      }
      if (index < FRAMES - 1) frame = requestAnimationFrame(draw);
    };
    draw(began);
  }

  const show = name => {
    const beat = document.querySelector(`.splash-beat${name}`);
    beat.classList.add('is-on');
    return beat;
  };
  // 글자 두 장면은 바로 시작하고, 달러 장면은 이미지가 다 와야 나와요. WAIT 만큼 더 기다려도 안 오면 그냥 열어요.
  parsed.then(() => {
    if (state !== 'waiting') return;
    state = 'playing';
    show('.is-korea');
    later(() => show('.is-america'), AMERICA);
    later(leave, PAID + WAIT);
    Promise.all([sheet.decode(), new Promise(done => later(done, PAID))]).then(() => {
      if (state !== 'playing') return;
      timers.forEach(clearTimeout);
      spin(show('.is-paid').querySelector('canvas'));
      later(leave, HOLD);
    }).catch(() => later(leave, PAID));
  });
})();
