// Foundations reference the public Toss Design System documentation.
// Display sizes, spacing, radii and brand settings are Junglemaker extensions.
export const FONTS = {
  'Noto Sans KR': "'Noto Sans KR','DM Sans',-apple-system,BlinkMacSystemFont,sans-serif",
  'DM Sans': "'DM Sans','Noto Sans KR',-apple-system,BlinkMacSystemFont,sans-serif",
  'System': "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif",
  'Serif': "Georgia,'Batang',serif",
};
export const DEFAULT_CONFIG = {
  version: 1,
  typography: {
    font: 'Noto Sans KR', headingFont: 'Noto Sans KR', headingStyle: 'normal',
    scale: {t1:{size:30,line:40},t2:{size:26,line:35},t3:{size:22,line:31},t4:{size:20,line:29},t5:{size:17,line:25.5},t6:{size:15,line:22.5},t7:{size:13,line:19.5}},
    display:{desktop:56,mobile:36},
  },
  colors: {
    grey:{50:'#f9fafb',100:'#f2f4f6',200:'#e5e8eb',300:'#d1d6db',400:'#b0b8c1',500:'#8b95a1',600:'#6b7684',700:'#4e5968',800:'#333d4b',900:'#191f28'},
    blue:{50:'#e8f3ff',100:'#c9e2ff',200:'#90c2ff',300:'#64a8ff',400:'#4593fc',500:'#3182f6',600:'#2272eb',700:'#1b64da',800:'#1957c2',900:'#194aa6'},
    roles:{primary:'blue500',primaryHover:'blue600',primaryStrong:'blue900',primarySoft:'blue50',accent:'blue200',background:'grey50',surface:'#ffffff',text:'grey900',body:'grey700',muted:'grey600',border:'grey200'},
  },
  layout:{spacingUnit:4,radius:12,controlHeight:48},
  brand:{name:'정글메이커',text:'junglemaker.',font:'DM Sans',textSize:27,textWeight:800,logoHeight:34,logoMobileHeight:28},
  images:{logo:{url:'',alt:'정글메이커'},favicon:{url:'',alt:''},homeHero:{url:'',alt:'정글메이커 글로벌 마케팅'},ctaBackground:{url:'',alt:''}},
  navigation:[{label:'서비스',url:'./#services'},{label:'일하는 방식',url:'./#approach'},{label:'견적 안내',url:'estimate.html'}],
};

const copy = value => JSON.parse(JSON.stringify(value));
const safeNumber = (value, fallback, min, max) => Number.isFinite(Number(value)) && value !== '' && value != null ? Math.max(min, Math.min(max, Number(value))) : fallback;
export const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export function driveFileId(value) {
  try {
    const url = new URL(value);
    if (!['drive.google.com','docs.google.com'].includes(url.hostname) || url.protocol !== 'https:') return null;
    const id = url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || url.searchParams.get('id');
    return /^[\w-]{10,}$/.test(id || '') ? id : null;
  } catch { return null; }
}
export function safeImageUrl(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || text.length > 2048) return '';
  if (/^(?:assets\/|\/assets\/)[\w./%-]+$/.test(text) && !text.includes('..')) return text;
  try { const url = new URL(text); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
function safeNavUrl(value) {
  return typeof value === 'string' && /^(?:\.\/|[a-zA-Z0-9][\w/-]*\.html(?:[?#][^\s<>]*)?$|#[\w-]+$)/.test(value) && !/[<>"'\\]/.test(value) && !value.includes('..') ? value : '';
}
export function sanitizeConfig(input = {}) {
  const out = copy(DEFAULT_CONFIG);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const name of ['font','headingFont']) if (Object.hasOwn(FONTS,input.typography?.[name])) out.typography[name] = input.typography[name];
  if (['normal','italic'].includes(input.typography?.headingStyle)) out.typography.headingStyle = input.typography.headingStyle;
  for (const token of Object.keys(out.typography.scale)) {
    const value = input.typography?.scale?.[token];
    out.typography.scale[token].size = safeNumber(value?.size,out.typography.scale[token].size,11,80);
    out.typography.scale[token].line = safeNumber(value?.line,out.typography.scale[token].line,out.typography.scale[token].size,120);
  }
  out.typography.display.desktop = safeNumber(input.typography?.display?.desktop,56,30,88);
  out.typography.display.mobile = safeNumber(input.typography?.display?.mobile,36,26,56);
  for (const palette of ['grey','blue']) for (const step of Object.keys(out.colors[palette])) {
    if (isColor(input.colors?.[palette]?.[step])) out.colors[palette][step] = input.colors[palette][step].toLowerCase();
  }
  for (const role of Object.keys(out.colors.roles)) {
    const value = input.colors?.roles?.[role];
    if (isColor(value) || /^(grey|blue)(50|[1-9]00)$/.test(value || '')) out.colors.roles[role] = value;
  }
  out.layout.spacingUnit = safeNumber(input.layout?.spacingUnit,4,2,8);
  out.layout.radius = safeNumber(input.layout?.radius,12,0,32);
  out.layout.controlHeight = safeNumber(input.layout?.controlHeight,48,40,64);
  for (const field of ['name','text']) if (typeof input.brand?.[field] === 'string' && input.brand[field].trim()) out.brand[field] = input.brand[field].trim().slice(0,60);
  if (Object.hasOwn(FONTS,input.brand?.font)) out.brand.font = input.brand.font;
  for (const [field,min,max] of [['textSize',18,48],['textWeight',400,900],['logoHeight',20,72],['logoMobileHeight',18,56]]) out.brand[field] = safeNumber(input.brand?.[field],out.brand[field],min,max);
  for (const key of Object.keys(out.images)) {
    out.images[key].url = safeImageUrl(input.images?.[key]?.url);
    if (typeof input.images?.[key]?.alt === 'string') out.images[key].alt = input.images[key].alt.slice(0,200);
  }
  if (Array.isArray(input.navigation)) {
    const items = input.navigation.slice(0,10).filter(item => typeof item?.label === 'string' && item.label.trim() && safeNavUrl(item.url)).map(item=>({label:item.label.trim().slice(0,30),url:safeNavUrl(item.url)}));
    if (items.length) out.navigation = items;
  }
  return out;
}
export function resolveColor(config, token) {
  if (isColor(token)) return token;
  const match = /^(grey|blue)(50|[1-9]00)$/.exec(token || '');
  return match ? config.colors[match[1]][match[2]] : '#191f28';
}
export function cssVariables(config) {
  const c = sanitizeConfig(config), vars = {};
  for (const [token,value] of Object.entries(c.typography.scale)) {
    vars[`--${token}-size`] = `${value.size/16}rem`;
    vars[`--${token}-line`] = String(value.line/value.size);
  }
  vars['--font'] = FONTS[c.typography.font];
  vars['--heading-font'] = FONTS[c.typography.headingFont];
  vars['--heading-style'] = c.typography.headingStyle;
  for (const palette of ['grey','blue']) for (const [step,value] of Object.entries(c.colors[palette])) vars[`--${palette}-${step}`] = value;
  for (const [role,value] of Object.entries(c.colors.roles)) vars[`--color-${role}`] = resolveColor(c,value);
  vars['--paper'] = vars['--color-background']; vars['--white'] = vars['--color-surface']; vars['--ink'] = vars['--color-text'];
  vars['--green'] = vars['--color-primary']; vars['--lime'] = vars['--color-accent']; vars['--muted'] = vars['--color-muted']; vars['--line'] = vars['--color-border'];
  vars['--green-light'] = vars['--color-primarySoft'];
  vars['--display-desktop'] = `${c.typography.display.desktop/16}rem`; vars['--display-mobile'] = `${c.typography.display.mobile/16}rem`;
  vars['--space-unit'] = `${c.layout.spacingUnit/16}rem`; vars['--radius'] = `${c.layout.radius}px`; vars['--control-height'] = `${c.layout.controlHeight}px`;
  vars['--brand-font'] = FONTS[c.brand.font]; vars['--brand-size'] = `${c.brand.textSize/16}rem`; vars['--brand-weight'] = String(c.brand.textWeight);
  vars['--logo-height'] = `${c.brand.logoHeight}px`; vars['--logo-mobile-height'] = `${c.brand.logoMobileHeight}px`;
  return vars;
}
export function resolveImage(config, manifest, slot) {
  const url = config.images[slot]?.url;
  if (!url) return '';
  if (driveFileId(url)) {
    const saved = manifest?.assets?.[slot];
    return saved?.source === url && /^assets\/managed\/[\w.-]+$/.test(saved.path || '') ? saved.path : '';
  }
  return safeImageUrl(url);
}
export function exportedConfig(value) { return JSON.stringify(sanitizeConfig(value),null,2)+'\n'; }
