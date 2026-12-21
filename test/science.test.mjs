import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handlers} from '../src/events.mjs';
import {createScience} from '../src/science.mjs';
import {clean,catalog,selectSources,createResearch} from '../src/research.mjs';
import {piResult,openSession,usageOf} from '../src/agent.mjs';
import {model,provider,thinking,fetchArgs} from '../src/bridge.mjs';
import {preferences,newMemory,remember,contextText} from '../src/context.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const invoke=async(r,name,p={})=>JSON.parse((await r.tools.find(t=>t.name===name).execute('test',p)).content[0].text);
test('Pi uses only the approved tools in an in-memory session',async()=>{
  const session=await openSession(createResearch().tools);
  try{
    assert.deepEqual(session.getActiveToolNames().sort(),['feishu_catalog','feishu_outline','feishu_search','feishu_section','load_skill','pubmed_search']);
    assert.equal(session.sessionManager.isPersisted(),false);
    assert.equal(session.model.id,model);
    assert.equal(session.thinkingLevel,thinking);
    assert.ok(session.model.contextWindow>0);
  }finally{session.dispose();}
});
test('group transport failures are distinct from empty answers and never replay the turn',async()=>{
  const failure=()=>piResult({stopReason:'error',errorMessage:'fetch failed: disconnected before secure TLS connection was established (ECONNRESET) private'});
  assert.throws(failure,/^Error: pi_network$/);
  assert.throws(()=>piResult({stopReason:'error',errorMessage:'401 unauthorized'}),/pi_auth/);
  const events=[];
  let calls=0;
  const respond=createScience({member:{key:'group',serviceOwner:'owner',group:true},
    check:async()=>'owner',report:name=>events.push(name),openLibrary:()=>null,
    ask:async()=>{calls++;failure();}});
  const reply=await respond('group','针对抛光水产品，有啥创意选题吗');
  assert.match(reply,/网络中断/);
  assert.doesNotMatch(reply,/private/);
  assert.equal(calls,1);
  assert.deepEqual(events,['pi_network']);
});
test('reject model fallback and never emit reasoning',()=>{
  const msg={role:'assistant',provider,model,thinkingLevel:thinking,content:[{type:'thinking',text:'omit'},{type:'text',text:'ok'}]};
  assert.equal(piResult(msg),'ok');
  for(const variation of [{model:'unknown'},{thinkingLevel:'low'},{provider:'other'}]) assert.throws(()=>piResult({...msg,...variation}),/model_mismatch/);
});
test('literal keyword and explicit sender link only, no arbitrary tools or full document',async()=>{
  assert.equal(catalog.length,11);
  assert.equal(selectSources('读一下 '+catalog[1].redirect+'?extra=123')[0].url,catalog[1].url);
  const [d]=selectSources('https://example.feishu.cn/wiki/test123');
  assert.throws(()=>fetchArgs(d),/invalid_scope/);
  assert.throws(()=>fetchArgs(d,{scope:'keyword',keywords:['.*']}),/invalid_scope/);
  assert.throws(()=>fetchArgs({url:'https://evil.test'},{scope:'outline'}),/invalid_source/);
  assert.equal(fetchArgs(d,{scope:'keyword',keywords:['毛孔','1.5%']}).at(-1),'毛孔|1\\.5%');
  const r=createResearch({sources:[d],read:()=>assert.fail()});
  assert.ok((await invoke(r,'feishu_search',{doc:'toner',keywords:['a']})).error);
  assert.ok((await invoke(r,'load_skill',{name:'../../etc'})).error);
  assert.match((await invoke(r,'load_skill',{name:'visual-topics'})).method,/观察对象/);
  assert.deepEqual(r.stats.skills,['visual-topics']);
  assert.doesNotMatch(clean('文字<img src="hidden"/> https://example.com/sensitive \n<cite type="user" user-id="ou_12345678901234567890">name</cite>'),/hidden|sensitive|name|ou_/);
});
test('outline IDs stay private, section and keyword pages share one source number',async()=>{
  const r=createResearch({read:async(d,p)=>{
    if(p.scope==='outline') return {revision:3,content:'<h2 id="abc45678900"><b>指标</b></h2>'};
    if(p.scope==='section') assert.equal(p.anchor,'abc45678900');
    return {revision:3,content:'a'.repeat(2600)+'下一页'};
  }});
  const arg={doc:'toner',section:1};
  assert.ok((await invoke(r,'feishu_section',arg)).error);
  const outline=await invoke(r,'feishu_outline',{doc:'toner'});
  assert.deepEqual(outline.headings,[{section:1,title:'指标'}]);
  assert.equal(r.refs.size,0);
  const first=await invoke(r,'feishu_section',arg);
  assert.equal(first.more,true);
  assert.equal(first.fragment.length,2600);
  const second=await invoke(r,'feishu_section',{...arg,page:2});
  assert.equal(second.fragment,'下一页');
  assert.equal(second.more,false);
  assert.equal((await invoke(r,'feishu_search',{doc:'toner',keywords:['指标']})).cite,first.cite);
  assert.equal(r.refs.size,1);
});
test('empty search returns no source and changed revision blocks stale text',async()=>{
  let revision=1;
  const r=createResearch({read:async()=>({content:'',revision})});
  await invoke(r,'feishu_outline',{doc:'toner'});
  const params={doc:'toner',keywords:['未知']};
  assert.equal((await invoke(r,'feishu_search',params)).cite,undefined);
  assert.equal(r.refs.size,0);
  revision++;
  await assert.rejects(invoke(r,'feishu_search',params),/source_blocked/);
  assert.ok(r.blocked);
});
function fixture(){
  const f={requests:[],reads:[],owner:'me',deny:false,fragments:[]};
  f.respond=createScience({check:async()=>f.owner,read:async (d,p)=>{
    f.reads.push([d.id,p.scope]);if(f.deny)throw Error('denied');
    return {content:'原始内部片段'+f.reads.length,revision:1};
  },resolveModel:async()=>({selected:{contextWindow:999999,id:model,provider}}),
  ask:async(payload,onText,r)=>{
    f.requests.push(payload);
    const page=await invoke(r,'feishu_search',{doc:'toner',keywords:['指标']});
    f.fragments.push(page.fragment);
    return {answer:'答案 [1]',usage:usageOf([{input:11,output:4,cacheRead:3},{totalTokens:35}],{tokens:35,contextWindow:999999})};
  }});
  return f;
}
test('no delegation to other identities or unapproved links',async()=>{
  const f=fixture();
  assert.equal(await f.respond('other','抛光水'),undefined);
  assert.equal(f.reads.length,0);
  f.deny=true;
  assert.match(await f.respond('me','抛光水'),/检索中断/);
  assert.match(await f.respond('me','https://malicious.example/foo'),/当前支持/);
  assert.equal(f.requests.length,1);
});
test('refresh evidence, never replay tool text, show separate window and cumulative counts, reset and revoke',async()=>{
  const f=fixture();
  const answer=await f.respond('me','抛光水');
  assert.ok(answer.includes(catalog.find(d=>d.id==='toner').url));
  assert.deepEqual(f.reads,[['toner','keyword']]);
  const usage=await f.respond('me','/context');
  assert.match(usage,/35 \/ 999,999/);
  assert.match(usage,/累计 53/);
  assert.equal(f.requests.length,1);
  assert.equal(f.reads.length,1);
  await f.respond('me','继续');
  assert.equal(f.requests[1].history.length,1);
  assert.doesNotMatch(JSON.stringify(f.requests),/原始内部片段/);
  assert.notEqual(f.fragments[0],f.fragments[1]);
  await f.respond('me','/new');
  assert.match(await f.respond('me','/context'),/还没有/);
  await f.respond('me','抗衰');
  assert.equal(f.requests[2].history.length,0);
  f.deny=true;
  assert.match(await f.respond('me','继续'),/检索中断/);
  assert.equal(f.requests.length,3);
});
test('older reminders use questions only, preferences are explicit and isolated',()=>{
  let m=newMemory();
  for(let i=1;i<=55;i++) m=remember(m,{question:'问题'+i,answer:'旧证据'+i,sources:[]});
  assert.equal(m.history.length,48);
  assert.equal(m.summary.length,7);
  assert.equal(m.summary[0],'第1轮 问题1');
  assert.doesNotMatch(JSON.stringify(m.summary),/旧证据/);
  assert.match(contextText(m,{id:'other',provider,contextWindow:1000000}),/1,000,000/);
  const dir=mkdtempSync(join(tmpdir(),'dwtest-'));
  try{
    preferences('me','平台=抖音 数量=3',dir);
    assert.deepEqual(preferences('other',undefined,dir),{});
    assert.match(preferences('me','平台=其他 任意=不能保存',dir),/没有保存/);
    assert.deepEqual(preferences('me',undefined,dir),{平台:'抖音',数量:'3'});
    preferences('me','清空',dir);
    assert.deepEqual(preferences('me',undefined,dir),{});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('Feishu receives a plain text answer with original message binding, once',async()=>{
  const f=fixture(),replies=[];
  const e=handlers({respond:f.respond,report:()=>{},reply:async p=>{replies.push(p);return {code:0}}});
  const input={message:{message_type:'text',chat_type:'p2p',message_id:'m1',content:JSON.stringify({text:'抛光水'})},sender:{sender_type:'user',sender_id:{open_id:'me'}}};
  await Promise.all([1,2].map(()=>e['im.message.receive_v1'](input)));
  await new Promise(r=>setImmediate(r));
  assert.equal(replies.length,1);
  assert.equal(replies[0].data.msg_type,'text');
  assert.equal(replies[0].path.message_id,'m1');
  assert.match(JSON.parse(replies[0].data.content).text,/答案/);
});
