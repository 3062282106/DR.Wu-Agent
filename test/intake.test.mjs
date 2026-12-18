import test from 'node:test';
import assert from 'node:assert/strict';
import {rank} from '../src/social.mjs';
import {retryReply} from '../src/events.mjs';
import {createTeam} from '../src/team.mjs';
test('social requires comparable cohort, deduplicates links, excludes missing metrics, ties and paid crossovers',()=>{
 const now=new Date('2026-12-18');
 const data=Array.from({length:10},(_,i)=>({platform:'抖音',source:'蝉妈妈',title:'毛孔实验',day:'2026-12-01',format:'视频',kind:'自然',size:'小',category:'护肤',metric:'播放量',value:i+1,url:'https://www.douyin.com/video/'+i}));
 assert.equal(rank(data.slice(1),now).length,0);
 const extra=(v)=>({...data[0],url:'https://www.douyin.com/video/20',...v});
 const results=rank([...data,...data,extra({value:null}),extra({kind:'投放',value:50}),extra({day:'2022-01-01'})],now);
 assert.equal(results.length,1);assert.equal(results[0].同组百分位,90);
 data[0].value=10;assert.equal(rank(data,now).length,0);
});
test('transport retries keep original message uuid and stop on permanent failures',async()=>{
 const req={data:{uuid:'fixed'}};let count=0;
 await retryReply(async p=>{assert.equal(p,req);if(++count<3)throw Object.assign(Error(),{code:'ECONNRESET'});return {code:0};},req,async()=>{});
 assert.equal(count,3);
 await assert.rejects(retryReply(async()=>{throw Error('permission');},req),/permission/);
});
test('only the same speaker in the same topic may steer the active turn',async()=>{
 const ready=Promise.withResolvers(),done=Promise.withResolvers(),seen=[];
 const team=createTeam({account:async()=>({openId:'ou_a',tenant:'t'}),check:async()=>'ou_a',ask:async(p,stream,r)=>{
  if(!seen.length){
   r.register(async x=>{seen.push(x);return true;});ready.resolve();await done.promise;
  }else assert.match(p.history[0].question,/竖版/);
  return {answer:'ok',usage:{}};
 }});
 const meta={tenant:'t',topic:'group:app:t:oc_x:a'};
 const work=team.respond('ou_a','提问',null,null,meta);
 await ready.promise;
 assert.match(await team.supplement('ou_b','竖版',meta),/没有/);
 assert.match(await team.supplement('ou_a','竖版',{...meta,topic:'other'}),/没有/);
 assert.match(await team.supplement('ou_a','竖版',meta),/提交/);
 done.resolve();await work;
 assert.deepEqual(seen,['竖版']);
 assert.equal(await team.respond('ou_a','继续',null,null,meta),'ok');
});
