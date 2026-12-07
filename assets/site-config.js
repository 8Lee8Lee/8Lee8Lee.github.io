import {DEFAULT_CONFIG,sanitizeConfig,cssVariables,resolveImage} from './theme-core.js';
const baseUrl = new URL('../', import.meta.url);
let manifest = {assets:{}};
let activeConfig = DEFAULT_CONFIG;

function textBrand(config) {
  const fragment = document.createDocumentFragment();
  const mark = document.createElement('span'); mark.className='brand-mark'; mark.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++) mark.append(document.createElement('i'));
  const text=document.createElement('span'); text.className='brand-wordmark'; text.textContent=config.brand.text;
  fragment.append(mark,text); return fragment;
}
function applyBrand(config) {
  const src=resolveImage(config,manifest,'logo');
  document.querySelectorAll('.brand').forEach(element=>{
    element.replaceChildren(textBrand(config)); element.setAttribute('aria-label',`${config.brand.name} 홈`);
    if(!src)return;
    const image=new Image(); image.className='brand-image'; image.alt=config.images.logo.alt || config.brand.name; image.referrerPolicy='no-referrer';
    image.onload=()=>{if(activeConfig===config)element.replaceChildren(image);};
    image.src=new URL(src,baseUrl).href;
  });
}
function applyImage(config,slot,selector,className) {
  const element=document.querySelector(selector); if(!element)return;
  element.querySelectorAll(`.${className}`).forEach(image=>image.remove()); element.classList.remove('has-custom-image');
  const src=resolveImage(config,manifest,slot); if(!src)return;
  const image=new Image(); image.className=className; image.alt=config.images[slot].alt; image.referrerPolicy='no-referrer';
  image.onload=()=>{if(activeConfig===config){element.append(image);element.classList.add('has-custom-image');}};
  image.src=new URL(src,baseUrl).href;
}
function applyNavigation(config) {
  for(const selector of ['.desktop-nav','#mobile-nav']){
    const nav=document.querySelector(selector); if(!nav)continue;
    nav.replaceChildren(...config.navigation.map(item=>{const a=document.createElement('a');a.textContent=item.label;a.href=new URL(item.url,baseUrl).href;if(a.pathname===location.pathname&&!a.hash)a.setAttribute('aria-current','page');return a;}));
    if(selector==='#mobile-nav' && document.body.classList.contains('quote-page')) {const cta=document.createElement('a');cta.textContent='메인으로 ←';cta.href=new URL('./',baseUrl).href;nav.append(cta);}
  }
}
export function applyConfig(input) {
  const config=sanitizeConfig(input); activeConfig=config;
  for(const [name,value] of Object.entries(cssVariables(config)))document.documentElement.style.setProperty(name,value);
  applyBrand(config);applyNavigation(config);
  applyImage(config,'homeHero','.hero-art','configured-home-hero');applyImage(config,'ctaBackground','.cta-panel','configured-cta-bg');
  if(new URLSearchParams(location.search).has('configPreview')&&window.parent!==window){
    document.querySelectorAll('a[href]').forEach(link=>{const url=new URL(link.href);if(url.origin===location.origin){url.searchParams.set('configPreview','1');link.href=url.href;}});
  }
  const favicon=resolveImage(config,manifest,'favicon');const faviconLink=document.querySelector('link[rel="icon"]');if(faviconLink){faviconLink.href=new URL(favicon||'assets/favicon.svg',baseUrl).href;if(favicon)faviconLink.removeAttribute('type');else faviconLink.type='image/svg+xml';}
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',cssVariables(config)['--color-primary']);
}

async function init(){
  const files=await Promise.allSettled(['data/site-config.json','data/asset-manifest.json'].map(async path=>{const response=await fetch(new URL(path,baseUrl),{cache:'no-cache'});if(!response.ok)throw Error('설정 읽기 실패');return response.json();}));
  if(files[1].status==='fulfilled')manifest=files[1].value;
  applyConfig(files[0].status==='fulfilled'?files[0].value:DEFAULT_CONFIG);
  // A draft affects only an explicitly embedded, same-origin preview.
  if(new URLSearchParams(location.search).has('configPreview') && window.parent!==window){
    window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='jm:config-preview'){applyConfig(event.data.config);window.parent.postMessage({type:'jm:config-applied'},location.origin);}});
    window.parent.postMessage({type:'jm:config-ready'},location.origin);
  }
}
init();
