import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {parsePost,cleanItems,playerUrl,isPlayingMessage,shortCount,countStart} from '../assets/influencer-core.js';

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
test('a row can carry its own video, with or without a post link',()=>{
  const a=LINKS[0][0],v='https://drive.google.com/file/d/abcDEF0123456789/view';
  const rows=python(`print(json.dumps(s.parse_rows([['ID','URL','영상'],['@a','${a}','${v}'],['@b','','${v}2']])))`);
  assert.deepEqual(rows.map(r=>[r.platform,r.video_source]),[['tiktok',v],['file',v+'2']]);
  assert.match(python(`print(json.dumps(s.drive_download('${v}')))`),/^https:\/\/drive\.usercontent\.google\.com\/download\?id=abcDEF0123456789&/);
  const [linked,alone]=cleanItems({items:[{url:a,video:'assets/managed/x.mp4',stats:{likes:3,comments:-1,shares:'9'}},{url:v,video:'assets/managed/y.mp4'}]});
  assert.equal(linked.platform,'tiktok');assert.deepEqual(linked.stats,{likes:3});assert.equal(alone.platform,'file');
  assert.equal(cleanItems({items:[{url:a,video:'https://evil.invalid/x.mp4'}]})[0].video,'');
});
test('profile and counts are read from a TikTok page, including escaped names',()=>{
  const page='{"nickname":"a\\\\u002Fb \\"q\\"","avatarThumb":"https:\\\\u002F\\\\u002Fx.test\\\\u002Fa.jpg","originCover":"https://x.test/c.jpg","stats":{"diggCount":4541,"shareCount":2435,"commentCount":151}}';
  const details=python(`s.fetch=lambda *a,**k:(${JSON.stringify(page.replaceAll('\\\\','\\'))}.encode(),'','');print(json.dumps(s.read_tiktok({'url':'x'})))`);
  assert.equal(details.name,'a/b "q"');assert.equal(details.avatar,'https://x.test/a.jpg');assert.deepEqual(details.stats,{likes:4541,comments:151,shares:2435});
});
test('large counts are shortened',()=>{assert.equal(shortCount(4541),'4,541');assert.equal(shortCount(23199),'23,199');assert.equal(shortCount(231300),'23.1만');});
test('counting starts below the real number and never invents reactions',()=>{
  for(const value of [0,1,5,151,4544,231300])for(const r of [0,.5,.999]){const start=countStart(value,()=>r);assert.ok(start>=0&&start<=value&&value-start<=60,`${value}`);}
});
