import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fragmentCache} from '../src/doc-cache.mjs';
import {createScience} from '../src/science.mjs';
import {traceRequest,tick,stage} from '../src/performance.mjs';
import {ideaIndex} from '../src/visuals.mjs';
import {nextCheckpoint,evidence} from '../src/evidence.mjs';
import {openAlex,europePMC} from '../src/literature.mjs';
import {sceneData} from '../src/scene.mjs';
import {teamQueue} from '../src/team.mjs';
import {setTimeout as pause} from 'node:timers/promises';
const source={url:'doc'},query={scope:'keyword',keywords:['保湿']};
test('cache rechecks access, refreshes changed text and fails closed',async()=>{
 let revision=1,calls=0;
 const read=fragmentCache(async(_,opts)=>{
  if(!revision)throw Error('denied');
  if(opts.scope==='keyword')calls++;
  return {revision,content:'v'+revision};
 });
 await read(source,query);await read(source,query);
 assert.equal(calls,1);
 revision=2;assert.equal((await read(source,query)).content,'v2');
 assert.equal(calls,2);
 revision=0;await assert.rejects(read(source,query),/denied/);
});
test('coalescing is isolated from individual abort signals',async()=>{
 let count=0;
 const read=fragmentCache(async()=>{count++;await pause(5);return {revision:1,content:'text'}});
 const controller=new AbortController();
 const a=read(source,{...query,signal:controller.signal}),b=read(source,query);
 controller.abort();await assert.rejects(a);assert.equal((await b).content,'text');assert.equal(count,1);
});
test('queue keeps trace boundaries across pending users and hides message content',async()=>{
 const queue=teamQueue(),records=[];
 await Promise.all([1,2,3].map(n=>traceRequest(true,r=>records.push(r),()=>queue('one','private string',null,async()=>{
  tick('tool_calls',n);stage('pi_prompt');await pause(4);
 },()=>assert.fail()))));
 assert.deepEqual(records.map(r=>r.counts.tool_calls).sort(),[1,2,3]);
 assert.equal(new Set(records.map(r=>r.id)).size,3);
 assert.ok(!JSON.stringify(records).includes('private'));
});
test('used status and method synonyms survive incremental idea indexing',()=>{
 const rank=ideaIndex();
 const x={创意标题:'A',拍摄方法:'水珠摊开',使用状态:'待使用'};
 const rows=[{创意标题:'无关'},x];
 assert.equal(rank('液滴铺展',rows)[0][1],'A');
 x.使用状态='已使用';assert.equal(rank('液滴铺展',rows)[0][0],'已使用');
 assert.equal(rank('液滴铺展',[]).length,0);
});
test('feedback draft belongs to actor and needs explicit confirmation',async()=>{
 let writes=0;
 const ask=async(p,_,r)=>{await r.tools.find(t=>t.name==='suggest_team_memory').execute('id',{note:'试拍固定灯位后才可对照'});return {answer:'收到'}};
 const respond=createScience({ask,check:async()=>'owner',brain:{get:async()=>({}),command:async()=>{writes++;return 'submitted'}},
  member:{key:'k',group:true,serviceOwner:'owner'}});
 const say=(actor,q)=>respond('k',q,null,null,{actor});
 assert.match(await say('user','这次试拍固定灯位后才可对照'),/尚未共享/);
 await say('another','确认加入团队记忆');assert.equal(writes,0);
 assert.equal(await say('user','确认加入团队记忆'),'submitted');
 await say('user','确认加入团队记忆');assert.equal(writes,1);
});
test('incomplete source never advances and study design is a hint',()=>{
 assert.equal(nextCheckpoint('prior',{complete:false},Date.now()),'prior');
 assert.equal(nextCheckpoint('prior',{complete:true,failed:true},Date.now()),'prior');
 assert.match(evidence({title:'In vitro model',types:['Randomized Controlled Trial']}),/间接/);
 assert.match(evidence({types:['Systematic Review']}),/综述/);
 assert.match(evidence({types:[]}),/待核对/);
});
test('two independent literature cursors fetch both pages before advancing',async()=>{
 for(const fn of [openAlex,europePMC]){
  const coverage={};let requests=0;
  const get=async url=>{
   requests++;
   if(requests===2)assert.ok(url.searchParams.has('page')||url.searchParams.has('cursorMark'));
   return {ok:true,json:async()=>fn===openAlex?{results:[{id:'missing'}],meta:{count:2}}:
    {resultList:{result:[{title:'test'}]},hitCount:2,nextCursorMark:'more'}};
  };
  await fn({terms:['皮肤'],since:'2026-01-01',batch:true,coverage},undefined,get);
  assert.equal(coverage.complete,true);assert.equal(requests,2);
 }
});
test('strip light supports fixed surfaces and enforces optical bounds',()=>{
 const spec={sweep:true,title:'光泽',note:'类比',before:'左',after:'右',objects:[{shape:'slab',color:'#ffeeaa',size:[1,1,1],at:[0,0,0],roughness:.5}]};
 assert.equal(sceneData(spec).sweep,true);
 spec.objects[0].roughness=1.2;assert.throws(()=>sceneData(spec),/roughness/);
});
test('partial image retry is actor scoped and does not regenerate or resend delivered images',async()=>{
 let n=0;
 const received=[];
 const s=createScience({check:async()=>'me',generate:async()=>Buffer.from('img'+(++n))});
 const run=(actor,q)=>s('me',q,undefined,async b=>{
   if(String(b)==='img2'&&received.length===1){received.push('failed');throw Error('upload')}
   received.push(String(b));
 },{actor});
 assert.match(await run('A','/生图 生成三张 微距'),/补发图片/);
 assert.match(await run('B','补发图片'),/没有/);
 assert.match(await run('A','补发图片'),/已发送/);
 assert.match(await run('A','补发图片'),/没有/);
 assert.deepEqual(received,['img1','failed','img2','img3']);
 assert.equal(n,3);
});
test('draft cleanup skips fresh drafts and unrelated files',async t=>{
 const fs=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {cleanDrafts}=await import('../src/imagegen.mjs');
 const dir=await fs.mkdtemp(join((await import('node:os')).tmpdir(),'dw-clean-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const old='draft-12345678-0000-0000-0000-000000000000.png',fresh=old.replace('1234','2222');
 for(const x of [old,fresh,'draft-personal.png']){
  const file=join(dir,x);await fs.writeFile(file,'x');
  if(x!==fresh)await fs.utimes(file,1,1);
 }
 await cleanDrafts(dir);
 assert.deepEqual((await fs.readdir(dir)).sort(),[fresh,'draft-personal.png'].sort());
});
