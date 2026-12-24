// 큰 문장 아래 인플루언서 영상 줄과 첫 화면 핸드폰: 저장해 둔 커버를 먼저 보여 주고, 영상이 실제로 재생되기 시작하면 그 위로 영상이 나타나요.
import {cleanItems, playerUrl, isPlayingMessage, shortCount, countStart} from './influencer-core.js';

const baseUrl = new URL('../', import.meta.url);
const section = document.getElementById('influencer-section');
const track = document.getElementById('influencer-track');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const small = window.matchMedia('(max-width: 767px)');
const PLATFORM_NAMES = {tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', file: '영상'};
const SPEED = 42; // 1초에 움직이는 거리(px)
const cards = new Map(); // 카드 → {post, visible, player}

const ICONS = {
  tiktok: '<path d="M16.6 2h-3.4v13.7a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9.4a6.4 6.4 0 1 0 5.4 6.3V8.8A8 8 0 0 0 21 10.2V6.8a4.7 4.7 0 0 1-4.4-4.8z"/>',
  likes: '<path d="M12 21C5.5 16.3 2 12.8 2 8.7 2 5.6 4.4 3.3 7.3 3.3c1.9 0 3.6 1 4.7 2.6 1.1-1.6 2.8-2.6 4.7-2.6C19.6 3.3 22 5.6 22 8.7c0 4.1-3.5 7.6-10 12.3z"/>',
  comments: '<path fill-rule="evenodd" d="M12 3C6.5 3 2 6.7 2 11.3c0 2.7 1.6 5.1 4 6.6V22l4.2-2.6c.6.1 1.2.1 1.8.1 5.5 0 10-3.7 10-8.2S17.5 3 12 3zM7.5 12.7a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm4.5 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm4.5 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8z"/>',
  shares: '<path d="M13.5 3.5 22 11.3l-8.5 7.8v-4.7C8 14.4 4.6 16.2 2 20c.6-6.2 4.3-10.7 11.5-11.6z"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function image(className, path) {
  const img = element('img', className);
  img.alt = ''; img.decoding = 'async'; img.draggable = false;
  img.addEventListener('error', () => img.remove(), {once: true});
  img.src = new URL(path, baseUrl).href;
  return img;
}

// 직접 올린 영상 위에 올리는 프로필·채널 로고·좋아요·댓글·공유 (외부 플레이어는 자기 표시가 따로 있어요)
function createOverlay(post) {
  const overlay = element('span', 'influencer-overlay');
  const profile = element('span', 'influencer-profile');
  if (post.avatar) profile.append(image('influencer-avatar', post.avatar));
  const names = element('span', 'influencer-names');
  const title = post.name || post.author;
  if (title) names.append(element('b', '', title));
  if (post.author && post.author !== title) names.append(element('small', '', post.author));
  profile.append(names);
  overlay.append(profile);
  if (post.platform === 'tiktok') { const logo = element('span', 'influencer-logo'); logo.innerHTML = icon('tiktok'); overlay.append(logo); }
  const stats = element('span', 'influencer-stats');
  for (const [key, value] of Object.entries(post.stats)) {
    const stat = element('span', 'influencer-stat');
    stat.dataset.stat = key; stat.dataset.value = value;
    stat.innerHTML = icon(key); stat.append(element('span', 'influencer-count', shortCount(value))); stats.append(stat);
  }
  overlay.append(stats);
  return overlay;
}

function createCard(post, index, copy) {
  const linked = post.platform !== 'file';
  const native = !linked || Boolean(post.video);
  const card = element(linked ? 'a' : 'div', 'influencer-card');
  card.dataset.player = native ? 'video' : 'embed';
  if (linked) { card.href = post.url; card.target = '_blank'; card.rel = 'noopener noreferrer'; }
  const label = `${post.author || `${index + 1}번째`} ${PLATFORM_NAMES[post.platform]}${linked ? ' 게시물 새 창에서 보기' : ''}`;
  if (copy) { card.setAttribute('aria-hidden', 'true'); card.tabIndex = -1; }
  else { card.setAttribute('aria-label', label); if (!linked) card.setAttribute('role', 'img'); }
  const media = element('span', 'influencer-media');
  if (post.cover) {
    const cover = image('influencer-cover', post.cover);
    // 외부 플레이어 카드는 흐린 커버를 카드 끝까지 깔고, 그 안쪽에 커버와 영상을 놓아요.
    if (!native) media.append(image('influencer-back', post.cover));
    media.append(cover);
  }
  card.append(media);
  if (native) card.append(createOverlay(post));
  else if (post.author) card.append(element('span', 'influencer-name', post.author));
  cards.set(card, {post, native, visible: false, player: null, timers: new Map()});
  return card;
}

// 좋아요·댓글·공유가 제각각 뿅뿅 올라가요. 실제 숫자에 닿으면 멈추고, 카드가 다시 들어오면 새로 시작해요.
function startCounting(card, state) {
  if (calm.matches) return;
  card.querySelectorAll('.influencer-stat').forEach(stat => {
    const goal = Number(stat.dataset.value);
    const count = stat.querySelector('.influencer-count');
    let now = countStart(goal);
    count.textContent = shortCount(now);
    const tick = () => {
      if (now >= goal) return;
      const add = Math.min(goal - now, Math.random() < 0.7 ? 1 : 2 + Math.floor(Math.random() * 2));
      now += add;
      count.textContent = shortCount(now);
      stat.classList.remove('is-pop'); void stat.offsetWidth; stat.classList.add('is-pop');
      const plus = element('i', 'influencer-plus', `+${add}`);
      plus.style.setProperty('--drift', `${Math.round(Math.random() * 20 - 14)}px`);
      plus.addEventListener('animationend', () => plus.remove(), {once: true});
      stat.append(plus);
      state.timers.set(stat, setTimeout(tick, wait()));
    };
    // 몇 번은 연달아, 가끔은 쉬어 가며 올라가요. 숫자가 적은 항목은 더 천천히.
    const wait = () => (Math.random() < 0.35 ? 160 + Math.random() * 160 : 500 + Math.random() * 1100) * (goal - now < 12 ? 2 : 1);
    state.timers.set(stat, setTimeout(tick, 300 + Math.random() * 1200));
  });
}

function stopCounting(card, state) {
  state.timers.forEach((timer, stat) => {
    clearTimeout(timer);
    stat.classList.remove('is-pop');
    stat.querySelectorAll('.influencer-plus').forEach(plus => plus.remove());
    stat.querySelector('.influencer-count').textContent = shortCount(Number(stat.dataset.value));
  });
  state.timers.clear();
}

function startPlayer(card, state) {
  const {post, native} = state;
  const reveal = () => { if (state.player) card.classList.add('is-playing'); };
  let player;
  if (native) {
    player = document.createElement('video');
    player.muted = true; player.loop = true; player.playsInline = true; player.preload = 'auto';
    // 첫 장면이 실제로 그려진 다음에 영상을 드러내야 빈 화면이 보이지 않아요.
    if (player.requestVideoFrameCallback) player.requestVideoFrameCallback(reveal);
    else player.addEventListener('playing', reveal, {once: true});
    // 같은 영상이 나란히 보일 때는 서로 다른 장면에서 시작해요.
    if (state.offset) player.addEventListener('loadedmetadata', () => { if (Number.isFinite(player.duration)) player.currentTime = player.duration * state.offset; }, {once: true});
    player.src = new URL(post.video || post.url, baseUrl).href;
  } else {
    player = document.createElement('iframe');
    player.src = playerUrl(post, location.origin);
    player.allow = 'autoplay; encrypted-media'; player.title = ''; player.referrerPolicy = 'strict-origin-when-cross-origin';
    // 유튜브는 먼저 말을 걸어야 재생 상태를 알려 줘요.
    if (post.platform === 'youtube') player.addEventListener('load', () => player.contentWindow?.postMessage('{"event":"listening","id":1}', 'https://www.youtube-nocookie.com'));
  }
  player.className = 'influencer-player'; player.tabIndex = -1; player.setAttribute('aria-hidden', 'true');
  state.player = player;
  card.querySelector('.influencer-media').append(player);
  if (native) {
    startCounting(card, state);
    player.play().catch(() => {}); // 자동 재생이 막히면 커버가 그대로 남아요
  }
}

function stopPlayer(card, state) {
  if (!state.player) return;
  const player = state.player;
  state.player = null;
  stopCounting(card, state);
  card.classList.remove('is-playing');
  if (player instanceof HTMLVideoElement) { player.pause(); player.removeAttribute('src'); player.load(); }
  player.remove();
}

// 화면에 보이는 카드만 재생해요. 외부 플레이어는 무거워서 동시에 켜는 수를 제한해요.
function syncPlayers() {
  const active = !calm.matches && !document.hidden;
  let slots = small.matches ? 2 : 6;
  const waiting = [];
  cards.forEach((state, card) => {
    if (!active || !state.visible) stopPlayer(card, state);
    else if (state.player) { if (!state.native) slots--; }
    else if (state.native || playerUrl(state.post)) waiting.push([card, state]);
  });
  for (const [card, state] of waiting) {
    if (state.native) startPlayer(card, state);
    else if (slots > 0) { slots--; startPlayer(card, state); }
  }
}

// 첫 화면 핸드폰 안에도 같은 영상을 넣어요. 넘기는 움직임은 landing.js 가 맡아요.
const PHONE_SCREENS = 3;
function fillPhone(items) {
  const feed = document.getElementById('landing-feed');
  if (!feed) return;
  for (let i = 0; i < PHONE_SCREENS; i++) {
    const card = createCard(items[i % items.length], i, true);
    cards.get(card).offset = Math.floor(i / items.length) * .27 % 1;
    feed.append(card);
  }
  feed.closest('.landing-phone').hidden = false;
}

function render(items) {
  section.hidden = false;
  // 링크가 적어도 줄이 끊기지 않게, 넓은 화면보다 길어질 때까지 같은 순서로 채워요.
  const first = items.map((post, index) => createCard(post, index, false));
  track.append(...first);
  const step = () => first[0].offsetWidth + parseFloat(getComputedStyle(first[0]).marginRight);
  const enough = Math.ceil(Math.max(window.innerWidth, 2560) / step()) + 2;
  const repeats = Math.max(1, Math.ceil(enough / items.length));
  for (let i = 1; i < repeats; i++) track.append(...items.map((post, index) => createCard(post, index, true)));
  // 카드마다 따로 흘러서 왼쪽 화면 밖으로 나간 카드만 오른쪽 끝으로 돌아가요. (재생 중인 영상이 다시 시작되지 않게)
  const total = cards.size;
  [...cards.keys()].forEach((card, index) => card.style.setProperty('--at', (1 - (index + 1) / total).toFixed(5)));
  [...cards.values()].forEach((state, index) => { state.offset = Math.floor(index / items.length) * .382 % 1; });
  track.style.setProperty('--count', total);
  track.style.setProperty('--influencer-time', `${Math.round(total * step() / SPEED)}s`);

  fillPhone(items);

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => { const state = cards.get(entry.target); if (state) state.visible = entry.isIntersecting; });
    syncPlayers();
  }, {threshold: 0.15});
  cards.forEach((_, card) => observer.observe(card));
  window.addEventListener('message', event => {
    if (!/^https:\/\/www\.(tiktok|youtube-nocookie)\.com$/.test(event.origin)) return;
    cards.forEach((state, card) => {
      if (!state.player || state.player.contentWindow !== event.source) return;
      if (isPlayingMessage(state.post.platform, event.data)) card.classList.add('is-playing');
      // 틱톡은 autoplay 만으로 시작하지 않을 때가 있어서, 준비되면 재생을 한 번 더 요청해요.
      if (state.post.platform === 'tiktok' && event.data?.type === 'onPlayerReady') event.source.postMessage({type: 'play', 'x-tiktok-player': true}, event.origin);
    });
  });
  document.addEventListener('visibilitychange', syncPlayers);
}

async function init() {
  if (!section || !track) return;
  const response = await fetch(new URL('data/influencer.json', baseUrl), {cache: 'no-cache'});
  if (!response.ok) return;
  const items = cleanItems(await response.json());
  if (items.length) render(items);
}

init().catch(error => console.warn('인플루언서 영상:', error.message));
