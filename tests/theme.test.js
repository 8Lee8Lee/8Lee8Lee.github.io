import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DEFAULT_CONFIG,sanitizeConfig,cssVariables,resolveImage,driveFileId,safeImageUrl,exportedConfig} from '../assets/theme-core.js';

test('published configuration and documented foundation defaults are in sync',()=>{
  const saved=JSON.parse(fs.readFileSync(new URL('../data/site-config.json',import.meta.url),'utf8'));
  assert.deepEqual(sanitizeConfig(saved),saved);
  assert.deepEqual(Object.values(DEFAULT_CONFIG.typography.scale).map(t=>[t.size,t.line]),[[30,40],[26,35],[22,31],[20,29],[17,25.5],[15,22.5],[13,19.5]]);
});
test('semantic colors follow the edited grey palette without duplicating hex values',()=>{
  const input=structuredClone(DEFAULT_CONFIG);input.colors.grey[900]='#112233';input.colors.blue[500]='#445566';
  const vars=cssVariables(input);
  assert.equal(vars['--color-text'],'#112233');assert.equal(vars['--color-primary'],'#445566');assert.equal(vars['--green'],'#445566');
});
test('typography uses rem units and line-height ratios so browser font scaling remains available',()=>{
  const vars=cssVariables(DEFAULT_CONFIG);assert.equal(vars['--t1-size'],'1.875rem');assert.equal(vars['--t5-size'],'1.0625rem');assert.equal(vars['--t5-line'],'1.5');
});
test('untrusted settings cannot inject CSS, a font URL or script navigation',()=>{
  const config=sanitizeConfig({typography:{font:"url(https://evil.invalid/x)"},colors:{roles:{primary:'#fff;display:none'}},images:{logo:{url:'javascript:alert(1)'}},navigation:[{label:'unsafe',url:'javascript:alert(1)'}]});
  assert.equal(config.typography.font,DEFAULT_CONFIG.typography.font);assert.equal(config.colors.roles.primary,'blue500');assert.equal(config.images.logo.url,'');assert.deepEqual(config.navigation,DEFAULT_CONFIG.navigation);
});
test('numeric bounds and line heights prevent malformed layouts',()=>{
  const config=sanitizeConfig({typography:{scale:{t1:{size:500,line:1}}},brand:{logoHeight:999},layout:{radius:-4}});
  assert.equal(config.typography.scale.t1.size,80);assert.equal(config.typography.scale.t1.line,80);assert.equal(config.brand.logoHeight,72);assert.equal(config.layout.radius,0);
});
test('Drive images require a matching deployment manifest rather than a view-page hotlink',()=>{
  const url='https://drive.google.com/file/d/abcDEF0123456789/view?usp=sharing';
  const config=structuredClone(DEFAULT_CONFIG);config.images.logo.url=url;
  assert.equal(driveFileId(url),'abcDEF0123456789');assert.equal(resolveImage(config,{assets:{}},'logo'),'');
  assert.equal(resolveImage(config,{assets:{logo:{source:url,path:'assets/managed/logo-a123.png'}}},'logo'),'assets/managed/logo-a123.png');
  assert.equal(resolveImage(config,{assets:{logo:{source:'different',path:'assets/managed/logo-a123.png'}}},'logo'),'');
  assert.equal(driveFileId('https://drive.google.com.evil.invalid/file/d/abcDEF0123456789/view'),null);
});
test('direct images allow HTTPS and local assets without embedded credentials or traversal',()=>{
  assert.equal(safeImageUrl('https://example.com/logo.png'),'https://example.com/logo.png');assert.equal(safeImageUrl('assets/logo.svg'),'assets/logo.svg');
  assert.equal(safeImageUrl('https://user:pass@example.com/logo.png'),'');assert.equal(safeImageUrl('http://example.com/logo.png'),'');assert.equal(safeImageUrl('assets/../secrets.json'),'');
});
test('export includes only known settings and preserves custom logo configuration',()=>{
  const source=structuredClone(DEFAULT_CONFIG);source.images.logo.url='https://example.com/logo.svg';source.brand.name='새 브랜드';source.token='never-publish';
  const exported=JSON.parse(exportedConfig(source));assert.equal(exported.brand.name,'새 브랜드');assert.equal(exported.images.logo.url,'https://example.com/logo.svg');assert.equal('token' in exported,false);
});
