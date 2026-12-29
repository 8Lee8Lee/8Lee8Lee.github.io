// 흐릿하게 떠다니며 도는 달러 (맞춤 견적의 빈 목록). 홈 스플래시와 같은 크롬 달러를 작게 줄인 그림을 써요.
// 화면이 다시 그려져도 처음부터 다시 움직이지 않게, 요소 하나를 만들어 두고 자리만 옮겨요.
const COLS = 6, FRAMES = 30, SIZE = 180, TURN = 360 / 430; // dollar-soft.webp: 가로 6칸, 모두 30장. 뒤쪽 한 바퀴만 써요
// 달러 다섯 개가 글자 둘레를 빙 돌면서, 하나하나도 뱅글뱅글 돌아요. 앞으로 올수록 커지고 흐려져요.
const ORBIT = 9, SPINS = [2.2, 2.9, 2.5, 3.1, 2.7]; // 한 바퀴 공전(초), 달러마다 한 바퀴 자전(초)
const TINT = 'rgba(74, 67, 224, .4)'; // 브랜드 보라. 흰 글자가 위에서도 잘 읽혀요
const COINS = SPINS.map((spin, i) => ({spin, at: i / SPINS.length}));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let root = null, sheet = null, frame = 0;

// 원본은 끝으로 갈수록 느려지는 회전이라, 각도가 고르게 돌도록 그림 번호를 거꾸로 찾아요.
const frameAt = turn => (1 - Math.cbrt(TURN * (1 - turn))) * (FRAMES - 1);
function stamp(pen, index, alpha) {
  pen.globalAlpha = alpha;
  pen.drawImage(sheet, index % COLS * SIZE, Math.floor(index / COLS) * SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
}
function draw(now) {
  const t = now / 1000;
  for (const c of COINS) {
    const turn = (c.at + t / c.spin) % 1, at = frameAt(turn), index = Math.floor(at), part = at - index;
    const back = Math.max(0, (turn - .92) / .08); // 한 바퀴 끝에서 처음 그림으로 겹쳐 넘어가요
    c.pen.clearRect(0, 0, SIZE, SIZE);
    c.pen.globalCompositeOperation = 'lighter';
    stamp(c.pen, index, (1 - part) * (1 - back));
    if (part) stamp(c.pen, Math.min(FRAMES - 1, index + 1), part * (1 - back));
    if (back) stamp(c.pen, Math.round(frameAt(0)), back);
    c.pen.globalAlpha = 1; c.pen.globalCompositeOperation = 'source-atop';
    c.pen.fillStyle = TINT; c.pen.fillRect(0, 0, SIZE, SIZE);
    const a = (c.at + t / ORBIT) * Math.PI * 2, near = (Math.sin(a) + 1) / 2;
    c.el.style.transform = `translate(-50%, -50%) translate(${(Math.cos(a) * 40).toFixed(2)}cqw, ${(near * 90 - 55 + Math.sin(t * 1.7 + c.at * 9) * 10).toFixed(1)}px) rotate(${(Math.cos(a) * 16).toFixed(1)}deg) scale(${(.5 + near * .9).toFixed(3)})`;
    c.el.style.opacity = (.45 + near * .55).toFixed(2);
    c.el.style.zIndex = Math.round(near * 10);
  }
}
function tick(now) {
  if (!root.isConnected) { frame = 0; return; } // 서비스를 담아 빈 화면이 사라지면 멈춰요
  draw(now);
  frame = requestAnimationFrame(tick);
}
function build() {
  root = document.createElement('div');
  root.className = 'cq-float'; root.setAttribute('aria-hidden', 'true');
  for (const c of COINS) {
    c.el = document.createElement('canvas'); c.el.width = c.el.height = SIZE;
    c.pen = c.el.getContext('2d'); root.append(c.el);
  }
  sheet = new Image();
  sheet.src = new URL('splash/dollar-soft.webp', import.meta.url).href;
}
export async function floatDollars(host) {
  if (!host) return;
  if (!root) build();
  host.prepend(root);
  try { await sheet.decode(); } catch { return; } // 그림이 안 와도 안내 글은 그대로 보여요
  root.classList.add('is-ready');
  if (calm.matches) return draw(0);
  if (!frame && root.isConnected) frame = requestAnimationFrame(tick);
}
