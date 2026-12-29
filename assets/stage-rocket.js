// 맞춤 견적 맨 위 ‘지금 단계’ 장면: 0 발사대 → 1 발사 → 2 산 → 3 달 도착. 단계가 바뀌면 로켓이 그 자리까지 날아가요.
// 화면이 다시 그려져도 날던 로켓이 이어서 날도록, 캔버스 하나를 만들어 두고 자리만 옮겨요. 화면 밖에서는 멈췄다가 보일 때 날아가요.
const SHEET = {mountain: [0, 0, 1040, 520], pad: [1040, 0, 162, 222], moon: [1212, 0, 220, 220], rocket: [0, 520, 120, 204]}, ROLLS = 12; // stage-rocket.webp
const LEG = 1500, NIGHT = 'rgba(16, 11, 44, .7)'; // 한 단계 나는 시간(ms), 아직 못 간 곳에 덮는 어둠
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let root = null, canvas, pen, sheet, art = null, box = null, seen = false, frame = 0, last = 0;
let pos = 0, goal = 0, trip = null, roll = 0, orbit = 0, leave = null, shake = 0, puffs = [], stars = [];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
const rand = (a, b) => a + Math.random() * (b - a);
const bez = (p, t) => [0, 1].map(k => (1 - t) ** 3 * p[0][k] + 3 * (1 - t) ** 2 * t * p[1][k] + 3 * (1 - t) * t * t * p[2][k] + t ** 3 * p[3][k]);

// 원본 그림에서 필요한 조각만 떼어, 밝은 것과 어두운 것을 미리 만들어요.
function piece([x, y, w, h], {dark = false, fade = false} = {}) {
  const el = document.createElement('canvas'); el.width = w; el.height = h;
  const p = el.getContext('2d'); p.drawImage(sheet, x, y, w, h, 0, 0, w, h);
  if (dark) { p.globalCompositeOperation = 'source-atop'; p.fillStyle = NIGHT; p.fillRect(0, 0, w, h); }
  if (fade) { // 산 아래쪽은 바닥으로 스며들게
    const g = p.createLinearGradient(0, h * .55, 0, h * .97); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
    p.globalCompositeOperation = 'destination-out'; p.fillStyle = g; p.fillRect(0, h * .55, w, h);
    const side = p.createLinearGradient(0, 0, w, 0); [[0, 1], [.12, 0], [.86, 0], [1, 1]].forEach(([at, a]) => side.addColorStop(at, `rgba(0,0,0,${a})`));
    p.fillStyle = side; p.fillRect(0, 0, w, h);
  }
  return el;
}

// 연기는 가장자리가 부드러운 동그라미를 색마다 한 번만 그려 두고 써요.
const smoke = new Map();
function soft(hue) {
  if (!smoke.has(hue)) {
    const el = document.createElement('canvas'); el.width = el.height = 64;
    const p = el.getContext('2d'), g = p.createRadialGradient(32, 32, 0, 32, 32, 32);
    [[0, 1], [.45, .6], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgba(${hue},${a})`));
    p.fillStyle = g; p.fillRect(0, 0, 64, 64); smoke.set(hue, el);
  }
  return smoke.get(hue);
}

// 단계 이름표 자리를 기준으로 발사대·산·달과 날아갈 길을 정해요.
function measure() {
  const host = root.parentElement, list = host?.querySelector('.cq-stage-list');
  if (!list) return;
  const at = host.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  const rects = [...list.children].map(li => li.getBoundingClientRect()), names = [...list.children].map(li => li.firstElementChild.getBoundingClientRect());
  const top = Number.parseFloat(getComputedStyle(host).getPropertyValue('--sky-top')) || 0; // 좁은 화면에서는 글 아래부터 하늘
  const beside = !top; // 넓은 화면: 이름표가 그림 오른쪽. 좁은 화면: 이름표가 그림 아래
  const xs = rects.map((r, i) => (beside ? (r.left + names[i].left) / 2 : r.left + r.width / 2) - at.left);
  const w = Math.round(at.width), h = Math.round(at.height), step = xs[1] - xs[0];
  const floor = Math.round(beside ? h - 12 : names[0].top - at.top - 4);
  if (box && box.w === w && box.h === h && box.floor === floor && box.step === step && box.dpr === dpr) return;
  const s = Math.min(1.25, (floor - top) / 168, step / 172);
  canvas.width = w * dpr; canvas.height = h * dpr;
  const [a, b, c] = xs, moon = [c, floor - 84 * s], entry = orbitAt({moon, s}, 0).at;
  const s0 = [a, floor - 55 * s], s1 = [a, floor - 100 * s], s2 = [b - 16 * s, floor - 122 * s];
  const legs = [
    [s0, [a, mix(s0[1], s1[1], .3)], [a, mix(s0[1], s1[1], .7)], s1],
    [s1, [a, s1[1] - 48 * s], [mix(a, b, .5), floor - 84 * s], s2],
    [s2, [b + step * .16, s2[1] - 40 * s], [mix(b, c, .5), floor - 76 * s], entry],
  ].map(leg => Array.from({length: 61}, (_, i) => bez(leg, i / 60)));
  box = {w, h, floor, step, dpr, s, xs, moon, legs, dots: dotted(legs, 9 * Math.max(.7, s))};
  stars = Array.from({length: Math.round(w * h / 2600)}, () => ({x: (1 - Math.random() ** 1.7) * w, y: Math.random() * h, r: rand(.4, 1.3), tw: rand(.6, 2.4), at: rand(0, 7)}));
}
function dotted(legs, gap) {
  const out = []; let left = 0;
  legs.forEach((leg, n) => leg.forEach((p, i) => {
    if (!i) return;
    left -= Math.hypot(p[0] - leg[i - 1][0], p[1] - leg[i - 1][1]);
    if (left <= 0) { out.push({p, at: n + i / 60}); left = gap; }
  }));
  return out;
}
function along(v) {
  const n = Math.min(2, Math.floor(v)), leg = box.legs[n], f = (v - n) * 60, i = Math.min(59, Math.floor(f)), p = leg[i], q = leg[i + 1];
  return {at: [mix(p[0], q[0], f - i), mix(p[1], q[1], f - i)], turn: Math.atan2(q[0] - p[0], p[1] - q[1])};
}
// 달 둘레를 도는 자리. 위쪽 절반은 달 뒤로 지나가요.
function orbitAt({moon, s}, o) {
  const a = Math.PI * 1.08 + o, x = Math.cos(a) * 82 * s, y = Math.sin(a) * 24 * s, dx = -Math.sin(a) * 82, dy = Math.cos(a) * 24, k = -.3;
  return {at: [moon[0] + x * Math.cos(k) - y * Math.sin(k), moon[1] + x * Math.sin(k) + y * Math.cos(k)], turn: Math.atan2(dx, -dy) + k, near: Math.sin(a)};
}
const nearTurn = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

function where(t) {
  if (pos >= 3) { const o = orbitAt(box, orbit); return {...o, size: mix(.5, .62, (o.near + 1) / 2)}; }
  const p = along(pos), hover = 1 - clamp(Math.abs(pos - Math.round(pos)) * 8), idle = pos > .5 ? hover : 0;
  let {at: [x, y], turn} = p, size = pos < 2 ? mix(1, .84, clamp(pos - 1)) : mix(.84, .56, pos - 2);
  if (pos > 2.7) turn = mix(turn, nearTurn(turn, orbitAt(box, 0).turn), (pos - 2.7) / .3);
  if (leave) { const k = clamp(pos - 2); x += leave.x * k; y += leave.y * k; turn += leave.turn * k; } // 궤도에서 부드럽게 빠져나와요
  y += Math.sin(t * 2.1) * 3.5 * box.s * idle; turn += Math.sin(t * 1.3) * .05 * idle;
  return {at: [x, y], turn, size, near: 1};
}
const puff = p => { if (puffs.length < 260) puffs.push({age: 0, ...p}); };
function burst(x, y, n, reach) {
  for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(.25, 1) * reach; puff({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1, 2.6), grow: -1.2, life: rand(.6, 1.3), hue: i % 3 ? '255,255,255' : '176,156,255', drag: 2.2}); }
}

function move(dt) {
  if (trip) {
    trip.t += dt * 1000;
    const k = clamp(trip.t / trip.ms), before = pos;
    pos = mix(trip.from, trip.to, ease(k));
    roll += Math.abs(pos - before) * 34;
    if (k >= 1) {
      const up = trip.to > trip.from; pos = trip.to; trip = null; leave = null;
      if (pos >= 3) orbit = 0;
      if (up) { const p = pos >= 3 ? box.moon : along(pos).at; burst(p[0], p[1], pos >= 3 ? 70 : 26, (pos >= 3 ? 210 : 120) * box.s); }
    }
  } else if (pos >= 3) orbit += dt * 1.05;
  shake = trip && pos < .6 && trip.to > trip.from ? 1 - pos / .6 : 0;
  for (const p of puffs) { p.age += dt; const d = Math.exp(-(p.drag ?? 1) * dt); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.r = Math.max(.1, p.r + p.grow * dt); }
  puffs = puffs.filter(p => p.age < p.life);
}

function drawRocket(r, power, t) {
  const h = 88 * box.s * r.size, w = h * 120 / 204, [sx, sy, sw, sh] = SHEET.rocket;
  pen.save(); pen.translate(...r.at); pen.rotate(r.turn);
  if (power > .02) {
    const len = h * (.2 + power * .62) * (1 + Math.sin(t * 47) * .09 + Math.sin(t * 31) * .07), top = h * .43;
    pen.globalCompositeOperation = 'lighter';
    for (const [wide, long, stops] of [[.2, 1, ['rgba(255,150,84,.95)', 'rgba(255,74,128,.55)', 'rgba(110,70,255,0)']], [.1, .58, ['#fff', 'rgba(255,226,160,.9)', 'rgba(255,170,90,0)']]]) {
      const g = pen.createLinearGradient(0, top, 0, top + len * long); stops.forEach((c, i) => g.addColorStop(i / 2, c));
      pen.fillStyle = g; pen.beginPath(); pen.moveTo(-h * wide * .5, top);
      pen.bezierCurveTo(-h * wide * .95, top + len * long * .4, -h * wide * .2, top + len * long * .8, 0, top + len * long);
      pen.bezierCurveTo(h * wide * .2, top + len * long * .8, h * wide * .95, top + len * long * .4, h * wide * .5, top); pen.fill();
    }
    const glow = pen.createRadialGradient(0, top, 0, 0, top, h * .55); glow.addColorStop(0, `rgba(255,140,110,${.4 * power})`); glow.addColorStop(1, 'rgba(255,110,140,0)');
    pen.fillStyle = glow; pen.fillRect(-h * .6, top - h * .6, h * 1.2, h * 1.2);
    pen.globalCompositeOperation = 'source-over';
  }
  pen.drawImage(sheet, sx + Math.floor(roll) % ROLLS * sw, sy, sw, sh, -w / 2, -h / 2, w, h);
  pen.restore();
}
function drawOrbit(back) {
  const {moon, s} = box;
  pen.beginPath(); pen.ellipse(moon[0], moon[1], 82 * s, 24 * s, -.3, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
  pen.strokeStyle = `rgba(196,182,255,${mix(.14, .5, clamp(pos - 2)) * (back ? .6 : 1)})`; pen.lineWidth = 1.2; pen.stroke();
}
function draw(t) {
  const {w, h, floor, dpr, s, xs, moon} = box, {mountain, pad} = art;
  pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, w, h);
  if (shake) pen.translate(Math.sin(t * 71) * 1.6 * shake, Math.cos(t * 83) * 1.4 * shake);
  pen.fillStyle = '#fff';
  for (const st of stars) { pen.globalAlpha = (.25 + .6 * st.x / w) * (.55 + .45 * Math.sin(t * st.tw + st.at)); pen.beginPath(); pen.arc(st.x, st.y, st.r, 0, 7); pen.fill(); }
  pen.globalAlpha = 1;
  const near = clamp(pos - 1.2, 0, .6) / .6, home = clamp(pos - 2.3, 0, .6) / .6;
  // 달과 달무리
  const halo = pen.createRadialGradient(...moon, 30 * s, ...moon, 120 * s), pulse = home * (.42 + Math.sin(t * 1.6) * .06);
  halo.addColorStop(0, `rgba(140,112,255,${.1 + pulse})`); halo.addColorStop(1, 'rgba(120,90,255,0)');
  pen.fillStyle = halo; pen.fillRect(moon[0] - 120 * s, moon[1] - 120 * s, 240 * s, 240 * s);
  const r = where(t), hidden = r.near < 0, fly = trip ? 1 : 0;
  const power = trip ? (trip.to > trip.from ? 1 : .3) : pos >= 3 ? .3 : pos > 0 ? .42 : 0;
  drawOrbit(true);
  if (hidden) drawRocket(r, power, t);
  const m = 104 * s, lay = (pair, k, x, y, a, b) => { pen.drawImage(pair.dim, x, y, a, b); if (k) { pen.globalAlpha = k; pen.drawImage(pair.lit, x, y, a, b); pen.globalAlpha = 1; } };
  lay(art.moon, home, moon[0] - m / 2, moon[1] - m / 2, m, m);
  drawOrbit(false);
  const mw = 268 * s; lay(mountain, near, xs[1] - mw * .52, floor - mw * .5 + 14 * s, mw, mw / 2);
  const ph = 118 * s, pw = ph * 162 / 222; pen.drawImage(pad, xs[0] - pw * .5, floor - ph + 6 * s, pw, ph);
  // 지나온 길은 밝게, 남은 길은 흐리게
  for (const d of box.dots) { const past = d.at <= pos; pen.globalAlpha = past ? .95 : .34; pen.fillStyle = past ? '#b9a5ff' : '#fff'; pen.beginPath(); pen.arc(d.p[0], d.p[1], past ? 1.6 : 1.1, 0, 7); pen.fill(); }
  pen.globalAlpha = 1;
  // 연기와 불꽃
  if (fly && trip.to > trip.from) {
    const back = 40 * s * r.size, x = r.at[0] - Math.sin(r.turn) * back, y = r.at[1] + Math.cos(r.turn) * back;
    puff({x, y, vx: -Math.sin(r.turn) * 60 + rand(-12, 12), vy: Math.cos(r.turn) * 60 + rand(-12, 12), r: rand(2, 4) * s, grow: 9 * s, life: rand(.5, 1), hue: '206,196,255', soft: .42});
    if (pos < .9) for (const side of [-1, 1]) puff({x: xs[0] + side * 10 * s, y: floor - rand(4, 14) * s, vx: side * rand(40, 170) * s, vy: rand(-26, 4) * s, r: rand(6, 12) * s, grow: 17 * s, life: rand(.7, 1.5), hue: Math.random() < .3 ? '255,190,170' : '226,218,255', soft: .4});
  }
  for (const p of puffs) {
    const a = (p.soft ?? 1) * (1 - p.age / p.life);
    if (p.soft) { const d = p.r * 1.7; pen.globalAlpha = a; pen.drawImage(soft(p.hue), p.x - d, p.y - d, d * 2, d * 2); pen.globalAlpha = 1; }
    else { pen.fillStyle = `rgba(${p.hue},${a.toFixed(3)})`; pen.beginPath(); pen.arc(p.x, p.y, p.r, 0, 7); pen.fill(); }
  }
  if (!hidden) drawRocket(r, power, t);
}

function tick(now) {
  frame = 0;
  if (!root.isConnected || !seen || !art) return;
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (box) { move(dt); draw(now / 1000); }
  frame = requestAnimationFrame(tick);
}
function show() {
  if (!art || !root.isConnected) return;
  measure();
  if (calm.matches) { pos = goal; trip = null; orbit = .6; if (box) draw(0); return; }
  if (seen && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
}
async function build() {
  root = document.createElement('div'); root.className = 'cq-fly'; root.setAttribute('aria-hidden', 'true');
  canvas = document.createElement('canvas'); pen = canvas.getContext('2d'); root.append(canvas);
  new ResizeObserver(show).observe(root);
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; show(); }, {threshold: .35}).observe(root);
  calm.addEventListener('change', show);
  sheet = new Image(); sheet.src = new URL('splash/stage-rocket.webp', import.meta.url).href;
  try { await sheet.decode(); } catch { return; } // 그림이 안 와도 단계 글은 그대로 보여요
  const both = (at, more) => ({lit: piece(at, more), dim: piece(at, {...more, dark: true})});
  art = {mountain: both(SHEET.mountain, {fade: true}), moon: both(SHEET.moon), pad: piece(SHEET.pad)};
  root.classList.add('is-ready');
  show();
}
export function flyStage(host, level) {
  if (!host) return;
  if (!root) build();
  host.prepend(root);
  if (level !== goal) {
    goal = level;
    if (pos >= 3 && box) { const o = orbitAt(box, orbit), p = along(3); leave = {x: o.at[0] - p.at[0], y: o.at[1] - p.at[1], turn: nearTurn(orbitAt(box, 0).turn, o.turn) - orbitAt(box, 0).turn}; }
    trip = level === pos ? null : {from: pos, to: level, t: 0, ms: LEG * Math.abs(level - pos) ** .8};
  }
  show();
}
