// 인플루언서 영상 링크 규칙: 링크에서 플랫폼·영상 번호를 읽고, 재생 주소를 만들어요. (화면은 influencer.js)
const POST_LINKS = [
  ['tiktok', /^https:\/\/(?:www\.|m\.)?tiktok\.com\/(?:@[\w.-]+\/(?:video|photo)|v|embed\/v2|player\/v1)\/(\d{8,25})/i],
  ['youtube', /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:[^#]*&)?v=)([\w-]{11})(?![\w-])/i],
  ['youtube', /^https:\/\/youtu\.be\/([\w-]{11})(?![\w-])/i],
  ['instagram', /^https:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]{5,40})/i],
];
const COVER_PATH = /^assets\/(?:managed|influencer)\/[\w.-]+$/;
const VIDEO_FILE = /^https:\/\/[^\s"'<>]+\.(?:mp4|webm)(?:\?[^\s"'<>]*)?$/i;
const LOCAL_VIDEO = /^assets\/(?:managed|influencer)\/[\w.-]+\.(?:mp4|webm)$/;

export function parsePost(value) {
  const url = String(value ?? '').trim();
  for (const [platform, pattern] of POST_LINKS) {
    const match = url.match(pattern);
    if (match) return {platform, id: match[1], url};
  }
  if (VIDEO_FILE.test(url) || LOCAL_VIDEO.test(url)) return {platform: 'file', id: url, url};
  return null;
}

// data/influencer.json 을 그대로 믿지 않고 허용한 링크·이미지 경로만 남겨요.
export function cleanItems(data) {
  const seen = new Set();
  return (Array.isArray(data?.items) ? data.items : []).flatMap(item => {
    const video = LOCAL_VIDEO.test(item?.video || '') ? item.video : '';
    const post = parsePost(item?.url) || (video && {platform: 'file', id: video, url: video});
    if (!post || seen.has(`${post.platform}:${post.id}`)) return [];
    seen.add(`${post.platform}:${post.id}`);
    const image = value => (COVER_PATH.test(value || '') ? value : '');
    const text = value => (typeof value === 'string' ? value.trim().slice(0, 40) : '');
    const stats = Object.fromEntries(['likes', 'comments', 'shares'].filter(key => Number.isSafeInteger(item.stats?.[key]) && item.stats[key] >= 0).map(key => [key, item.stats[key]]));
    return [{...post, video, cover: image(item.cover), avatar: image(item.avatar), author: text(item.author), name: text(item.name), stats}];
  });
}

// 4541 → 4,541 · 231300 → 23.1만
export function shortCount(value) {
  return value < 100000 ? value.toLocaleString('ko-KR') : `${(Math.floor(value / 1000) / 10).toLocaleString('ko-KR')}만`;
}

// 숫자 올라가는 효과의 시작값. 실제 값보다 조금 낮게 시작해서 실제 값에서 멈추니, 없는 반응을 보여 주지 않아요.
export function countStart(value, random = Math.random) {
  return value - Math.min(value, Math.round(Math.min(60, 4 + value * 0.02) * (0.7 + random() * 0.3)));
}

// 소리 없이 자동 반복 재생되는 공식 플레이어 주소. 인스타그램은 자동 재생을 지원하지 않아 커버만 보여요.
export function playerUrl(post, origin = '') {
  if (post.platform === 'tiktok') {
    return `https://www.tiktok.com/player/v1/${post.id}?autoplay=1&loop=1&force_muted=1&controls=0&timestamp=0&rel=0&native_context_menu=0&closed_caption=0`;
  }
  if (post.platform === 'youtube') {
    const query = new URLSearchParams({autoplay: 1, mute: 1, loop: 1, playlist: post.id, controls: 0, playsinline: 1, rel: 0, disablekb: 1, enablejsapi: 1});
    if (/^https?:/.test(origin)) query.set('origin', origin);
    return `https://www.youtube-nocookie.com/embed/${post.id}?${query}`;
  }
  return '';
}

// 플레이어가 보내는 메시지에서 '지금 재생 중'인지 읽어요.
export function isPlayingMessage(platform, data) {
  if (platform === 'tiktok') return data?.['x-tiktok-player'] === true && data.type === 'onStateChange' && data.value === 1;
  if (platform !== 'youtube' || typeof data !== 'string') return false;
  try {
    const message = JSON.parse(data);
    return (message.event === 'onStateChange' && message.info === 1) || (message.event === 'infoDelivery' && message.info?.playerState === 1);
  } catch { return false; }
}
