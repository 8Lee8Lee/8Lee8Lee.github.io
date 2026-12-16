// 홈 첫 화면의 견적 배너 두 장(맞춤 견적 · 전체 견적) 그림 — 보이는 효과만 있어요 (링크·데이터는 건드리지 않아요).
// 배너는 home.js 가 첫 화면 슬라이드로 붙여 넣으면 그때 그림을 시작해요.
//   · 맞춤 견적: 채널 로고 4개가 비스듬한 궤도를 돌며 가운데 정글메이커 앞뒤로 지나가요 (앞은 크게·선명하게, 뒤는 작게·흐리게)
//   · 전체 견적: 점으로 된 미국 지도 위로, 한국에서 온 길이 서부에 닿아 동부까지 이어져요
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── 채널 로고 채우기 (아래 로고 줄 #partner-logo-list 의 이미지를 그대로) ──
  function fillLogos() {
    const imgs = [...document.querySelectorAll('#partner-logo-list img')];
    document.querySelectorAll('.jm-logo[data-logo]').forEach(tile => {
      if (tile.querySelector('img')) return;
      const src = imgs.find(img => (img.alt || '').toLowerCase().includes(tile.dataset.logo) && img.complete && img.naturalWidth);
      if (!src) return;
      const img = document.createElement('img');
      img.src = src.currentSrc || src.src; img.alt = ''; img.decoding = 'async';
      tile.classList.add('has-img'); tile.prepend(img);
    });
  }
  const band = document.getElementById('partner-logo-list');
  if (band) {
    new MutationObserver(() => setTimeout(fillLogos, 50)).observe(band, {childList: true, subtree: true});
    band.addEventListener('load', fillLogos, true);
  }
  const track = document.getElementById('hero-track');
  const boot = () => {
    fillLogos();
    document.querySelectorAll('.jm-orbit:not([data-init])').forEach(initOrbit);
    document.querySelectorAll('.jm-usmap:not([data-init])').forEach(initMap);
  };
  if (track) new MutationObserver(boot).observe(track, {childList: true});
  boot();

  // 화면에 보일 때만 돌려요
  function loop(el, step) {
    let running = false, visible = false;
    const tick = t => { if (!running) return; step(t); requestAnimationFrame(tick); };
    const start = () => { if (running || calm || !visible || document.hidden) return; running = true; requestAnimationFrame(tick); };
    const stop = () => { running = false; };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }, {threshold: .15}).observe(el);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    addEventListener('resize', () => step(performance.now()));
    step(performance.now());
  }

  // ── 맞춤 견적: 비스듬한 궤도 ──
  function initOrbit(orbit) {
    orbit.dataset.init = '1';
    const logos = [...orbit.querySelectorAll('.jm-logo')];
    const slide = orbit.closest('.jm-slide');
    let angle = -Math.PI / 2 + .35, speed = .0045, speedTarget = .0045, tilt = 0, tiltTarget = 0;
    slide?.addEventListener('pointermove', e => {
      const r = slide.getBoundingClientRect();
      speedTarget = .0045 + ((e.clientX - r.left) / r.width - .5) * .012;
      tiltTarget = ((e.clientY - r.top) / r.height - .5) * .5;
    }, {passive: true});
    slide?.addEventListener('pointerleave', () => { speedTarget = .0045; tiltTarget = 0; });
    loop(orbit, () => {
      speed += (speedTarget - speed) * .05; tilt += (tiltTarget - tilt) * .06; angle += speed;
      const w = orbit.clientWidth, h = orbit.clientHeight, cx = w / 2, cy = h * .52;
      const lw = logos[0]?.offsetWidth || 0, rx = Math.min(w * .42, (w - lw * 1.14) / 2), ry = h * (.19 + tilt * .2); // 앞쪽 로고(크게 보일 때)도 상자 밖으로 안 나가게
      let front = null, best = -2;
      logos.forEach((logo, i) => {
        const a = angle + i * Math.PI / 2;
        const depth = Math.sin(a); // -1 뒤 · 1 앞
        const x = cx + Math.cos(a) * rx, y = cy + depth * ry;
        const k = (depth + 1) / 2;
        const scale = .62 + k * .52;
        logo.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
        logo.style.zIndex = depth > 0 ? 4 : 1;
        logo.style.opacity = (.42 + k * .58).toFixed(3);
        logo.style.filter = depth < -.2 ? `blur(${((-depth - .2) * 2.2).toFixed(2)}px)` : 'none';
        if (depth > best) { best = depth; front = logo; }
      });
      logos.forEach(l => l.classList.toggle('is-front', l === front && best > .7));
      orbit.style.setProperty('--tilt', tilt.toFixed(3));
    });
  }

  // ── 전체 견적: 점으로 된 미국 지도 (본토 48개 주 윤곽을 단순하게 그린 것) ──
  // 경도·위도 [lon, lat] 순서. 북서쪽 끝(워싱턴)에서 시계 방향으로 돌아요.
  const US_OUTLINE = [
    [-124.7, 48.4], [-123.0, 49.0], [-95.2, 49.0], [-94.8, 49.4], [-93.0, 48.6], [-89.6, 48.0], [-92.1, 46.8], [-90.4, 46.6], [-87.4, 46.5], [-84.6, 46.5],
    [-84.7, 45.8], [-83.4, 45.0], [-83.3, 44.0], [-82.5, 43.9], [-82.4, 43.0], [-83.0, 42.3], [-83.5, 41.7], [-81.7, 41.5], [-80.1, 42.1], [-78.9, 42.9],
    [-77.6, 43.2], [-76.2, 43.5], [-75.3, 44.8], [-74.7, 45.0], [-71.5, 45.0], [-71.1, 45.3], [-70.3, 46.4], [-69.2, 47.45], [-67.8, 47.1], [-67.8, 45.7],
    [-67.0, 44.8], [-68.8, 44.3], [-70.2, 43.6], [-70.7, 42.9], [-70.6, 42.6], [-71.0, 42.3], [-70.0, 41.8], [-70.0, 41.6], [-71.1, 41.5], [-72.9, 41.25],
    [-74.0, 40.6], [-74.0, 40.0], [-74.9, 38.9], [-75.1, 38.7], [-75.2, 38.0], [-76.0, 36.9], [-75.5, 35.3], [-76.5, 34.7], [-77.9, 33.9], [-79.9, 32.8],
    [-81.0, 32.0], [-81.4, 30.4], [-80.6, 28.4], [-80.1, 26.7], [-80.2, 25.8], [-80.4, 25.2], [-81.1, 25.1], [-81.8, 26.1], [-82.7, 27.7], [-82.7, 28.9],
    [-83.7, 29.9], [-84.3, 30.0], [-85.7, 30.1], [-87.2, 30.4], [-88.0, 30.5], [-89.4, 30.3], [-89.4, 29.2], [-90.3, 29.1], [-91.5, 29.5], [-93.8, 29.7],
    [-94.8, 29.3], [-96.4, 28.4], [-97.2, 27.6], [-97.4, 26.0], [-99.5, 27.5], [-101.0, 29.8], [-102.4, 29.8], [-103.2, 29.0], [-104.5, 29.7], [-106.5, 31.8],
    [-108.2, 31.8], [-108.2, 31.3], [-111.1, 31.3], [-114.8, 32.5], [-117.1, 32.5], [-118.4, 33.8], [-120.6, 34.6], [-121.9, 36.6], [-122.5, 37.8], [-123.8, 39.4],
    [-124.4, 40.4], [-124.2, 41.9], [-124.5, 42.8], [-124.0, 46.2],
  ];
  const CITIES = {la: [-118.24, 34.05], sf: [-122.42, 37.77], sea: [-122.33, 47.6], ny: [-74.0, 40.71], chi: [-87.63, 41.88], dal: [-96.8, 32.78], mia: [-80.19, 25.76], atl: [-84.39, 33.75]};
  // 미국 지도에 흔히 쓰는 원뿔 도법 (Albers): 미국이 살짝 둥글게 휘어 보여요
  const albers = (() => {
    const r = d => d * Math.PI / 180, p1 = r(29.5), p2 = r(45.5), p0 = r(37.5), l0 = r(-96);
    const n = (Math.sin(p1) + Math.sin(p2)) / 2, C = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1), rho0 = Math.sqrt(C - 2 * n * Math.sin(p0)) / n;
    return ([lon, lat]) => { const th = n * (r(lon) - l0), rho = Math.sqrt(C - 2 * n * Math.sin(r(lat))) / n; return [rho * Math.sin(th), -(rho0 - rho * Math.cos(th))]; };
  })();
  function initMap(canvas) {
    canvas.dataset.init = '1';
    const ctx = canvas.getContext('2d');
    const poly = US_OUTLINE.map(albers);
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    const box = {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)};
    const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    let W = 1, H = 1, dpr = 1, dots = [], place = null;
    function layout() {
      const r = canvas.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height)); canvas.width = W * dpr; canvas.height = H * dpr;
      const pad = W * .06, sc = Math.min((W - pad * 2) / (box.x1 - box.x0), (H - pad * 2) / (box.y1 - box.y0));
      const ox = (W - (box.x1 - box.x0) * sc) / 2 - box.x0 * sc, oy = (H - (box.y1 - box.y0) * sc) / 2 - box.y0 * sc;
      place = ([x, y]) => [ox + x * sc, oy + y * sc];
      const step = Math.max(6, W / 82); dots = [];
      for (let py = 0; py < H; py += step) for (let px = (Math.round(py / step) % 2) * step / 2; px < W; px += step) {
        const gx = (px - ox) / sc, gy = (py - oy) / sc;
        if (inside(gx, gy)) dots.push([px, py, px / W]);
      }
    }
    const city = k => place(albers(CITIES[k]));
    // 길: 한국(왼쪽 바깥)에서 서부 도시로, 서부에서 동부·남부로
    const ROUTES = [['kr', 'la', 0], ['kr', 'sea', .35], ['la', 'dal', .6], ['la', 'chi', .8], ['sea', 'chi', 1.0], ['chi', 'ny', 1.25], ['dal', 'atl', 1.4], ['atl', 'mia', 1.6], ['dal', 'ny', 1.75]];
    const pt = k => (k === 'kr' ? [W * .01, H * .78] : city(k)); // 한국에서 오는 길: 지도 왼쪽 아래(태평양 쪽)에서 들어와요
    const curve = (a, b, u) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * .28; const v = 1 - u; return [v * v * a[0] + 2 * v * u * mx + u * u * b[0], v * v * a[1] + 2 * v * u * my + u * u * b[1]]; };
    let mx = 0, my = 0, tmx = 0, tmy = 0;
    const slide = canvas.closest('.jm-slide'), wrap = canvas.parentElement;
    slide?.addEventListener('pointermove', e => { const r = slide.getBoundingClientRect(); tmx = (e.clientX - r.left) / r.width - .5; tmy = (e.clientY - r.top) / r.height - .5; }, {passive: true});
    slide?.addEventListener('pointerleave', () => { tmx = 0; tmy = 0; });
    addEventListener('resize', layout); layout();
    loop(canvas, t => {
      mx += (tmx - mx) * .06; my += (tmy - my) * .06;
      if (wrap) wrap.style.transform = `perspective(1200px) rotateX(${(10 - my * 10).toFixed(2)}deg) rotateY(${(mx * 12).toFixed(2)}deg)`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      // 점: 서쪽에서 동쪽으로 빛이 훑고 지나가요
      const sweep = (t / 4200) % 1.4 - .2;
      for (const [x, y, u] of dots) {
        const near = Math.max(0, 1 - Math.abs(u - sweep) * 7);
        const s = 2.1 + near * 1.6;
        ctx.fillStyle = `rgba(225,222,255,${(.34 + near * .6).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x, y, s / 2 + .4, 0, Math.PI * 2); ctx.fill();
      }
      // 길
      ROUTES.forEach(([from, to, phase]) => {
        const A = pt(from), B = pt(to), head = ((t / 3000) - phase * .35) % 1.6;
        ctx.lineWidth = 1.3; ctx.strokeStyle = from === 'kr' ? 'rgba(255,209,102,.30)' : 'rgba(180,170,255,.24)';
        ctx.beginPath(); for (let i = 0; i <= 40; i++) { const [x, y] = curve(A, B, i / 40); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
        if (head >= 0 && head <= 1) {
          const tail = Math.max(0, head - .22);
          ctx.lineWidth = 2.4; ctx.strokeStyle = from === 'kr' ? 'rgba(255,209,102,.95)' : 'rgba(200,192,255,.95)';
          ctx.beginPath(); for (let i = 0; i <= 16; i++) { const [x, y] = curve(A, B, tail + (head - tail) * i / 16); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
          const [hx, hy] = curve(A, B, head);
          ctx.fillStyle = '#fff'; ctx.shadowColor = from === 'kr' ? '#ffd166' : '#a79dff'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(hx, hy, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        }
      });
      // 도시 핀
      Object.keys(CITIES).forEach((k, i) => {
        const [x, y] = city(k), pulse = ((t / 1600) + i * .17) % 1;
        ctx.strokeStyle = `rgba(167,157,255,${((1 - pulse) * .9).toFixed(3)})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 4 + pulse * 15, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = k === 'la' || k === 'sea' ? '#ffd166' : '#ffffff'; ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fill();
      });
    });
  }
})();
