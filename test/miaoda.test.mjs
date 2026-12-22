import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadFile,createWork,publishWork,miaodaConfig} from '../src/miaoda.mjs';
import {createScience} from '../src/science.mjs';

const fakeCfg={baseUrl:'https://yatsen2016.feishuapp.com/app/app_17mdtgs7nd2',apiKey:'secret-key-xyz'};
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');

test('miaodaConfig reads env overrides and returns null in test without env',async()=>{
 assert.equal(await miaodaConfig(),null);
 const cfg=await miaodaConfig({env:{MIAODA_API_KEY:'k',MIAODA_OPENAPI_URL:'https://yatsen2016.feishuapp.com/app/app_test/'}});
 assert.equal(cfg.baseUrl,'https://yatsen2016.feishuapp.com/app/app_test');
 assert.equal(cfg.apiKey,'k');
});
test('uploadFile enforces size/type guards and hides apiKey on failure',async()=>{
 await assert.rejects(()=>uploadFile(Buffer.alloc(10),'a.exe','application/octet-stream',fakeCfg),/miaoda_file_type/);
 await assert.rejects(()=>uploadFile(Buffer.alloc(8*1024*1024+1),'a.png','image/png',fakeCfg),/miaoda_file_size/);
 await assert.rejects(()=>uploadFile(tinyPng,'a.png','image/png',fakeCfg,async()=>{throw Error('boom secret-key-xyz')}),e=>{
  assert.doesNotMatch(e.message,/secret-key-xyz/);
  return true;
 });
});
test('publishWork uploads html and cover then posts work metadata',async()=>{
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url,auth:init.headers.Authorization,body:JSON.parse(init.body)});
  if(url.endsWith('/openapi/files'))return {ok:true,json:async()=>({fileUrl:'/spark/storage/'+calls.length,fileName:'f',contentType:'x',size:1})};
  return {ok:true,json:async()=>({id:'work-1'})};
 };
 const res=await publishWork({
  task:'T1',demo:'DW-1',dynamic:true,outputs:[Buffer.from('<!doctype html><html></html>')],cover:tinyPng,
  scene:{title:'剖面变化',before:'初始',after:'末态',note:'示意'},
  useDocs:[{source:{title:'抛光水资料',url:'https://yatsen2016.feishu.cn/wiki/abc'}}],qa:'试播通过',config:fakeCfg,fetcher
 });
 assert.equal(res.id,'work-1');
 assert.equal(calls.length,3);
 assert.equal(calls[0].auth,'Bearer secret-key-xyz');
 assert.equal(calls[0].body.contentType,'text/html');
 assert.equal(calls[1].body.contentType,'image/png');
 assert.equal(calls[2].body.htmlUrl,'/spark/storage/1');
 assert.equal(calls[2].body.coverUrl,'/spark/storage/2');
 assert.equal(calls[2].body.sourceIdeaId,'DW-1');
 assert.equal(calls[2].body.type,'Three.js 交互演示');
 assert.deepEqual(calls[2].body.references,['抛光水资料 · https://yatsen2016.feishu.cn/wiki/abc']);
 assert.equal(await createWork({title:'静态'},fakeCfg,async()=>({ok:true,json:async()=>({id:'w2'})})).then(x=>x.id),'w2');
});
test('createScience publishes only after successful delivery and tolerates publish failures',async()=>{
 let published=0;
 const s=createScience({check:async()=>'me',generate:async()=>tinyPng,
  publish:async()=>{published++;throw Error('network')}});
 const ok=await s('me','/生图 测试',undefined,async()=>{});
 assert.equal(published,1);
 assert.match(ok,/妙搭作品库同步失败/);
 const fail=await s('me','/生图 测试',undefined,async()=>{throw Error('upload')});
 assert.equal(published,1);
 assert.match(fail,/未能|补发/);
});
