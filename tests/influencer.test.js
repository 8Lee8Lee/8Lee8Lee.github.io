import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {parsePost,cleanItems,playerUrl,isPlayingMessage} from '../assets/influencer-core.js';

const LINKS=[
  ['https://www.tiktok.com/@some.one/video/7301234567890123456?lang=en','tiktok','7301234567890123456'],
  ['https://www.youtube.com/shorts/abcDEF_1234','youtube','abcDEF_1234'],
  ['https://www.youtube.com/watch?app=desktop&v=abcDEF_1234&t=3','youtube','abcDEF_1234'],
  ['https://youtu.be/abcDEF_1234?si=x','youtube','abcDEF_1234'],
  ['https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=x','instagram','C1a2B3c4D5e'],
  ['https://www.instagram.com/some.one/p/C1a2B3c4D5e/','instagram','C1a2B3c4D5e'],
  ['https://cdn.example.com/a.mp4?x=1','file','https://cdn.example.com/a.mp4?x=1'],
];
const python=code=>JSON.parse(execFileSync('python3',['-c',`import sys,json;sys.path.insert(0,'scripts');import sync_influencer as s;${code}`],{cwd:new URL('..',import.meta.url),encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}}));

test('post links are recognised the same way in the browser and in the sync script',()=>{
  const fromPython=python(`print(json.dumps([s.parse_post(u) for u in ${JSON.stringify(LINKS.map(l=>l[0]))}]))`);
  LINKS.forEach(([url,platform,id],i)=>{assert.deepEqual(parsePost(url),{platform,id,url});assert.deepEqual(fromPython[i],{platform,id,url});});
});
test('unsafe or unknown links and cover paths are dropped, and repeated posts show once',()=>{
  const ok=LINKS[0][0];
  const items=cleanItems({items:[{url:'javascript:alert(1)'},{url:'https://evil.invalid/tiktok.com/@a/video/7301234567890123456'},{url:ok,cover:'https://evil.invalid/a.jpg'},{url:ok},null]});
  assert.equal(items.length,1);assert.equal(items[0].cover,'');
  assert.deepEqual(cleanItems(null),[]);
});
test('players start muted and loop, and Instagram keeps its cover',()=>{
  assert.match(playerUrl(parsePost(LINKS[0][0])),/force_muted=1/);
  assert.match(playerUrl(parsePost(LINKS[1][0]),'https://a.test'),/mute=1&loop=1&playlist=abcDEF_1234/);
  assert.equal(playerUrl(parsePost(LINKS[4][0])),'');
});
test('the video appears only by a playing message',()=>{
  assert.equal(isPlayingMessage('tiktok',{'x-tiktok-player':true,type:'onStateChange',value:1}),true);
  assert.equal(isPlayingMessage('tiktok',{'x-tiktok-player':true,type:'onStateChange',value:3}),false);
  assert.equal(isPlayingMessage('youtube','{"event":"infoDelivery","info":{"playerState":1}}'),true);
  assert.equal(isPlayingMessage('youtube','not json'),false);
});
test('sheet rows work with or without a header, and switched-off rows are skipped',()=>{
  const a=LINKS[0][0],b=LINKS[1][0];
  assert.equal(python(`print(json.dumps(s.parse_rows([['${a}'],[''],['${b}'],['${a}']])))`).length,2);
  const rows=python(`print(json.dumps(s.parse_rows([['ID','URL','커버','활성화'],['@a.b','${a}','https://x.test/c.jpg','1'],['2','${b}','','0']])))`);
  assert.equal(rows.length,1);assert.equal(rows[0].cover_source,'https://x.test/c.jpg');assert.equal(rows[0].author,'@a.b');
});
