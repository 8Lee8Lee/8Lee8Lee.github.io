import {DEFAULT_CONFIG,FONTS,sanitizeConfig,cssVariables,resolveColor,driveFileId,exportedConfig} from './theme-core.js';
const frame=document.getElementById('site-preview'),form=document.getElementById('settings-form'),fields=document.getElementById('config-fields');
const editorStatus=document.getElementById('editor-status');
let draft=structuredClone(DEFAULT_CONFIG),published=structuredClone(DEFAULT_CONFIG),notifyTimer;
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const at=path=>path.split('.').reduce((value,key)=>value?.[key],draft);
function set(path,value){const keys=path.split('.');const last=keys.pop();keys.reduce((obj,key)=>obj[key],draft)[last]=value;}
function field(path,label,{type='text',min,max,step='1',help='',options}={}){
  const value=at(path);
  const input=options?`<select data-path="${path}">${options.map(([v,name])=>`<option value="${h(v)}" ${v===value?'selected':''}>${h(name)}</option>`).join('')}</select>`:`<input data-path="${path}" type="${type}" value="${h(value)}" ${min!=null?`min="${min}" max="${max}" step="${step}"`:''} ${type==='number'?'required':''}>`;
  return `<label class="config-field">${h(label)}${input}${help?`<small>${h(help)}</small>`:''}</label>`;
}
const fontChoices=Object.keys(FONTS).map(font=>[font,font==='System'?'시스템 글꼴':font==='Serif'?'시스템 명조체':font]);
const colorLabels={primary:'메인 컬러 · 주요 버튼',primaryHover:'메인 컬러 · 호버',primaryStrong:'진한 강조 배경',primarySoft:'옅은 강조 배경',accent:'보조 포인트',background:'페이지 배경',surface:'카드 · 입력창 배경',text:'제목 · 주요 텍스트',body:'본문 텍스트',muted:'보조 텍스트',border:'테두리 · 구분선'};
function colorField(path,label){
  const raw=at(path),config=sanitizeConfig(draft),color=resolveColor(config,raw);
  return `<div class="color-field"><label for="${path}">${h(label)}</label><div class="color-editor"><input type="color" value="${h(color)}" data-color-path="${path}" aria-label="${h(label)} 색상 선택"><input id="${path}" type="text" data-path="${path}" value="${h(raw)}" pattern="#[0-9a-fA-F]{6}|(grey|blue)(50|[1-9]00)" required aria-label="${h(label)} 색상 값" spellcheck="false"></div></div>`;
}
function renderFields(){
  fields.innerHTML=`<section class="config-group" id="typography-settings"><h2>01. Typography</h2><p>Text 1~7은 공개 TDS의 글자 크기·행간을 기본값으로 사용합니다. 각 페이지는 픽셀 대신 이 단계를 참조해요.</p><div class="config-field-row">${field('typography.font','본문 글꼴',{options:fontChoices})}${field('typography.headingFont','제목 글꼴',{options:fontChoices})}</div>${field('typography.headingStyle','제목 스타일',{options:[['normal','기본'],['italic','기울임']]})}${Object.entries(draft.typography.scale).map(([token,value],i)=>`<div class="type-token"><div class="type-token-header"><strong>Text ${i+1} <span>${token}</span></strong><span>${['매우 큰 제목','큰 제목','일반 제목','작은 제목','본문','작은 본문','보조 문구'][i]}</span></div><p class="type-token-preview" data-type-preview="${token}">브랜드의 다음 성장을 만듭니다.</p><div class="config-field-row">${field(`typography.scale.${token}.size`,'크기 (px)',{type:'number',min:11,max:80,step:'.5'})}${field(`typography.scale.${token}.line`,'행간 (px)',{type:'number',min:11,max:120,step:'.5'})}</div></div>`).join('')}<h3 class="config-subheading">메인 배너용 확장 단계</h3><div class="config-field-row">${field('typography.display.desktop','PC 큰 제목 (px)',{type:'number',min:30,max:88})}${field('typography.display.mobile','모바일 큰 제목 (px)',{type:'number',min:26,max:56})}</div></section>
  <section class="config-group" id="color-settings"><h2>02. Colors</h2><p>기본 팔레트와 역할별 색상을 연결합니다. 예를 들어 본문 색상에 grey700을 지정하면, Grey 700을 바꿀 때 본문도 함께 바뀝니다. #3182f6처럼 색상을 직접 입력할 수도 있어요.</p><h3 class="config-subheading">역할별 색상</h3><div class="color-grid">${Object.keys(draft.colors.roles).map(role=>colorField(`colors.roles.${role}`,colorLabels[role])).join('')}</div><h3 class="config-subheading">Grey scale · 50–900</h3><div class="color-grid">${Object.keys(draft.colors.grey).map(step=>colorField(`colors.grey.${step}`,`Grey ${step}`)).join('')}</div><details><summary class="config-subheading">Blue scale · 50–900</summary><div class="color-grid">${Object.keys(draft.colors.blue).map(step=>colorField(`colors.blue.${step}`,`Blue ${step}`)).join('')}</div></details><button type="button" id="reset-tokens" class="reset-token-button">텍스트 · 색상 · 컴포넌트를 기준값으로 복원</button></section>
  <section class="config-group" id="component-settings"><h2>03. Components</h2><p>버튼·입력창·카드에 쓰는 공통 규칙입니다. 아래 수치는 이 사이트에서 확장한 값이에요.</p><div class="config-field-row">${field('layout.spacingUnit','기본 간격 단위 (px)',{type:'number',min:2,max:8})}${field('layout.radius','모서리 반경 (px)',{type:'number',min:0,max:32})}</div>${field('layout.controlHeight','기본 버튼 · 입력창 높이 (px)',{type:'number',min:40,max:64})}</section>
  <section class="config-group" id="brand-settings"><h2>04. Brand & Images</h2><p>로고 이미지를 등록하면 텍스트 로고를 대체합니다. 이미지가 없거나 불러오지 못하면 아래 텍스트를 표시해요.</p><div class="config-field-row">${field('brand.name','브랜드 이름')}${field('brand.text','대체 텍스트 로고')}</div><div class="config-field-row">${field('brand.font','로고 글꼴',{options:fontChoices})}${field('brand.textSize','텍스트 로고 크기 (px)',{type:'number',min:18,max:48})}</div><div class="config-field-row">${field('brand.textWeight','텍스트 로고 굵기',{type:'number',min:400,max:900,step:'100'})}${field('brand.logoHeight','PC 로고 이미지 높이 (px)',{type:'number',min:20,max:72})}</div>${field('brand.logoMobileHeight','모바일 로고 이미지 높이 (px)',{type:'number',min:18,max:56})}${Object.entries({logo:'로고 이미지',favicon:'파비콘',homeHero:'메인 배너 이미지',ctaBackground:'하단 배너 배경 이미지'}).map(([slot,label])=>`<div class="image-setting"><h3>${label}</h3>${field(`images.${slot}.url`,'이미지 주소',{help:'HTTPS 이미지 주소, assets/ 경로 또는 구글 드라이브 공유 링크'})}${slot!=='favicon'?field(`images.${slot}.alt`,'이미지 설명 (ALT)'):''}</div>`).join('')}<div class="drive-hint"><strong>구글 드라이브 이미지도 등록할 수 있어요.</strong><br>로그아웃 상태에서도 다운로드 가능한 공유 링크를 사용해 주세요. 드라이브 이미지는 GitHub 저장 후 배포 과정에서 사이트용 파일로 복사됩니다. 새 주소의 미리보기는 첫 배포 후 확인할 수 있어요. 이미지 파일을 GitHub에 직접 올릴 필요는 없습니다.</div><h3 class="config-subheading">공통 메뉴</h3><label class="config-field">메뉴 목록 JSON<textarea class="config-textarea" data-navigation aria-label="공통 메뉴 목록 JSON" spellcheck="false">${h(JSON.stringify(draft.navigation,null,2))}</textarea><small>새 페이지를 만든 뒤 label과 url을 추가하면 공통 메뉴에 표시됩니다.</small></label></section>`;
  updatePreview();
}
function notify(text){editorStatus.textContent=text;}
function sendDraft(){if(frame.contentWindow)frame.contentWindow.postMessage({type:'jm:config-preview',config:sanitizeConfig(draft)},location.origin);}
function updatePreview(){
  const config=sanitizeConfig(draft),variables=cssVariables(config);
  for(const [key,value]of Object.entries(variables))document.getElementById('sample-surface').style.setProperty(key,value);
  document.querySelectorAll('[data-type-preview]').forEach(element=>{const token=config.typography.scale[element.dataset.typePreview];element.style.fontSize=`${token.size}px`;element.style.lineHeight=String(token.line/token.size);element.style.fontFamily=FONTS[config.typography.font];});
  document.querySelectorAll('[data-color-path]').forEach(element=>{const raw=element.dataset.colorPath.split('.').reduce((v,key)=>v?.[key],config);element.value=resolveColor(config,raw);});
  document.getElementById('config-output').value=exportedConfig(config);
  try{localStorage.setItem('jm.config.draft',JSON.stringify({config,base:exportedConfig(published)}));}catch{}
  clearTimeout(notifyTimer);notifyTimer=setTimeout(sendDraft,80);
}
form.addEventListener('input',event=>{
  const element=event.target;
  if(element.dataset.colorPath){set(element.dataset.colorPath,element.value);document.querySelector(`[data-path="${element.dataset.colorPath}"]`).value=element.value;}
  else if(element.dataset.path)set(element.dataset.path,element.type==='number'?(element.value===''?'':Number(element.value)):element.value);
  else if(element.hasAttribute('data-navigation')){
    try{const data=JSON.parse(element.value);if(!Array.isArray(data)||!data.length)throw Error();draft.navigation=data;element.setCustomValidity('');}catch{element.setCustomValidity('label과 url을 가진 배열 형태의 JSON을 입력해 주세요.');return;}
  }
  notify('미리보기 변경됨 · 아직 사이트 전체에 저장되지 않았어요.');updatePreview();
});
form.addEventListener('click',event=>{if(event.target.id==='reset-tokens'){for(const section of ['typography','colors','layout'])draft[section]=structuredClone(DEFAULT_CONFIG[section]);renderFields();notify('토큰 기준값을 복원했어요. 로고와 이미지 설정은 유지됩니다.');}});
form.addEventListener('submit',event=>event.preventDefault());
function valid(){if(!form.reportValidity())return false;for(const row of Object.values(draft.typography.scale)){if(Number(row.line)<Number(row.size)){notify('행간은 글자 크기 이상으로 입력해 주세요.');return false;}}return true;}
document.getElementById('copy-config').addEventListener('click',async()=>{if(!valid())return;try{await navigator.clipboard.writeText(exportedConfig(draft));notify('설정을 복사했어요. GitHub에서 저장을 열고 파일 내용을 전체 선택 → 붙여넣기 → Commit changes로 저장해 주세요.');}catch{const output=document.getElementById('config-output');output.closest('details').open=true;output.focus();output.select();notify('아래 JSON이 선택됐어요. 직접 복사한 뒤 GitHub에서 저장해 주세요.');}});
document.getElementById('download-config').addEventListener('click',()=>{if(!valid())return;const url=URL.createObjectURL(new Blob([exportedConfig(draft)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='site-config.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('설정 파일을 내려받았어요. 파일 다운로드만으로 공개 사이트가 바뀌지는 않습니다.');});
document.getElementById('import-config').addEventListener('click',()=>document.getElementById('config-file').click());
document.getElementById('config-file').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;try{if(file.size>200000)throw Error();draft=sanitizeConfig(JSON.parse(await file.text()));renderFields();notify('설정 파일을 미리보기에 불러왔어요. GitHub 저장 전에는 공개 사이트에 적용되지 않습니다.');}catch{notify('올바른 site-config.json 파일을 선택해 주세요.');}event.target.value='';});
function resizePreview(){const width=Number(document.getElementById('preview-size').value);const shell=document.getElementById('preview-shell');const scale=Math.min(1,Math.max(shell.clientWidth,1)/width);const maximum=parseFloat(getComputedStyle(shell).maxHeight);const visibleHeight=Math.min(1000*scale,Number.isFinite(maximum)?maximum:Infinity);frame.style.width=`${width}px`;frame.style.height=`${visibleHeight/scale}px`;frame.style.transform=`scale(${scale})`;shell.style.height=`${visibleHeight}px`;}
new ResizeObserver(resizePreview).observe(document.getElementById('preview-shell'));
document.getElementById('preview-size').addEventListener('change',resizePreview);
document.getElementById('preview-page').addEventListener('change',event=>{document.getElementById('preview-status').textContent='페이지 불러오는 중';frame.src=`${event.target.value}?configPreview=1`;});
window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==frame.contentWindow)return;if(event.data?.type==='jm:config-ready')sendDraft();if(event.data?.type==='jm:config-applied')document.getElementById('preview-status').textContent='미리보기 적용됨 · 공개 사이트 저장 전';});
frame.addEventListener('load',sendDraft);
async function init(){
  try{const response=await fetch('data/site-config.json',{cache:'no-cache'});if(!response.ok)throw Error();published=sanitizeConfig(await response.json());draft=structuredClone(published);notify('배포된 설정을 불러왔어요. 변경 후 GitHub에 저장해 주세요.');
    try{const saved=JSON.parse(localStorage.getItem('jm.config.draft'));if(saved?.base===exportedConfig(published)&&exportedConfig(saved.config)!==exportedConfig(published)){draft=sanitizeConfig(saved.config);notify('이 브라우저에서 저장하지 않은 초안을 불러왔어요.');}}catch{}
  }catch{notify('배포된 설정을 읽지 못해 기본값을 표시하고 있어요. 저장 전에 현재 설정을 확인해 주세요.');}
  renderFields();frame.src='index.html?configPreview=1';resizePreview();
}
init();
