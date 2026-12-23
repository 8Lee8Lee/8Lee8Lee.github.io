// 메인 배너 아래 인플루언서 영상 줄: 저장해 둔 커버를 먼저 보여 주고, 영상이 실제로 재생되기 시작하면 그 위로 영상이 나타나요.
import {cleanItems, playerUrl, isPlayingMessage} from './influencer-core.js';

const baseUrl = new URL('../', import.meta.url);
const section = document.getElementById('influencer-section');
const track = document.getElementById('influencer-track');
const toggle = document.getElementById('influencer-toggle');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const small = window.matchMedia('(max-width: 767px)');
const PLATFORM_NAMES = {tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', file: '영상'};
const SPEED = 42; // 1초에 움직이는 거리(px)
const cards = new Map(); // 카드 → {post, visible, player}
let paused = calm.matches;

function createCard(post, index, copy) {
  const isFile = post.platform === 'file';
  const card = document.createElement(isFile ? 'div' : 'a');
  card.className = 'influencer-card';
  card.dataset.platform = post.platform;
  if (!isFile) { card.href = post.url; card.target = '_blank'; card.rel = 'noopener noreferrer'; }
  const label = `${post.author ? `${post.author} ` : `${index + 1}번째 `}${PLATFORM_NAMES[post.platform]}${isFile ? '' : ' 게시물 새 창에서 보기'}`;
  if (copy) { card.setAttribute('aria-hidden', 'true'); card.tabIndex = -1; }
  else { card.setAttribute('aria-label', label); if (isFile) card.setAttribute('role', 'img'); }
  const media = document.createElement('span');
  media.className = 'influencer-media';
  if (post.cover) {
    const img = document.createElement('img');
    img.className = 'influencer-cover'; img.alt = ''; img.decoding = 'async'; img.draggable = false;
    img.addEventListener('error', () => img.remove(), {once: true});
    // 가로 영상은 틱톡 플레이어처럼 흐린 배경 위에 전체 장면을 보여 줘요. (영상으로 바뀔 때 화면이 튀지 않게)
    img.addEventListener('load', () => {
      if (img.naturalWidth <= img.naturalHeight || post.platform === 'file') return;
      const back = img.cloneNode(); back.className = 'influencer-cover is-blurred';
      img.classList.add('is-wide'); img.before(back);
    }, {once: true});
    img.src = new URL(post.cover, baseUrl).href;
    media.append(img);
  }
  card.append(media);
  if (post.author) {
    const name = document.createElement('span');
    name.className = 'influencer-name'; name.textContent = post.author;
    card.append(name);
  }
  cards.set(card, {post, visible: false, player: null});
  return card;
}

function startPlayer(card, state) {
  const {post} = state;
  const reveal = () => { if (state.player) card.classList.add('is-playing'); };
  let player;
  if (post.platform === 'file') {
    player = document.createElement('video');
    player.muted = true; player.loop = true; player.playsInline = true; player.preload = 'auto';
    // 첫 장면이 실제로 그려진 다음에 영상을 드러내야 빈 화면이 보이지 않아요.
    if (player.requestVideoFrameCallback) player.requestVideoFrameCallback(reveal);
    else player.addEventListener('playing', reveal, {once: true});
    player.src = new URL(post.url, baseUrl).href;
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
  if (post.platform === 'file') player.play().catch(() => {}); // 자동 재생이 막히면 커버가 그대로 남아요
}

function stopPlayer(card, state) {
  if (!state.player) return;
  const player = state.player;
  state.player = null;
  card.classList.remove('is-playing');
  if (player instanceof HTMLVideoElement) { player.pause(); player.removeAttribute('src'); player.load(); }
  player.remove();
}

// 화면에 보이는 카드만 재생해요. 외부 플레이어는 무거워서 동시에 켜는 수를 제한해요.
function syncPlayers() {
  const active = !paused && !document.hidden;
  let slots = small.matches ? 2 : 6;
  const waiting = [];
  cards.forEach((state, card) => {
    if (!active || !state.visible) stopPlayer(card, state);
    else if (state.player) { if (state.post.platform !== 'file') slots--; }
    else if (state.post.platform === 'file' || playerUrl(state.post)) waiting.push([card, state]);
  });
  for (const [card, state] of waiting) {
    if (state.post.platform === 'file') startPlayer(card, state);
    else if (slots > 0) { slots--; startPlayer(card, state); }
  }
}

function setPaused(value) {
  paused = value;
  section.classList.toggle('is-paused', paused);
  toggle.setAttribute('aria-pressed', String(paused));
  toggle.setAttribute('aria-label', paused ? '영상 다시 움직이기' : '영상 멈추기');
  syncPlayers();
}

function render(items) {
  section.hidden = false;
  const group = copy => {
    const list = document.createElement('div');
    list.className = 'influencer-group';
    if (copy) list.setAttribute('aria-hidden', 'true');
    return list;
  };
  const first = group(false);
  first.append(...items.map((post, index) => createCard(post, index, false)));
  track.append(first);
  // 링크가 적어도 줄이 끊기지 않게, 한 묶음이 넓은 화면보다 길어질 때까지 채워요.
  const width = first.scrollWidth;
  const repeats = Math.min(12, Math.max(1, Math.ceil(Math.max(window.innerWidth, 2560) / Math.max(width, 1))));
  for (let i = 1; i < repeats; i++) first.append(...items.map((post, index) => createCard(post, index, true)));
  const second = group(true);
  for (let i = 0; i < repeats; i++) second.append(...items.map((post, index) => createCard(post, index, true)));
  track.append(second);
  track.style.setProperty('--influencer-time', `${Math.round(first.scrollWidth / SPEED)}s`);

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
  toggle.addEventListener('click', () => setPaused(!paused));
  setPaused(paused);
}

async function init() {
  if (!section || !track || !toggle) return;
  const response = await fetch(new URL('data/influencer.json', baseUrl), {cache: 'no-cache'});
  if (!response.ok) return;
  const items = cleanItems(await response.json());
  if (items.length) render(items);
}

init().catch(error => console.warn('인플루언서 영상:', error.message));
