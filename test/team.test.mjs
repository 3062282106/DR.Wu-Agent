import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import * as Lark from '@larksuiteoapi/node-sdk';
import {createTeam,teamQueue} from '../src/team.mjs';
import {handlers} from '../src/events.mjs';
import {catalog} from '../src/research.mjs';
import {conversationStore} from '../src/sessions.mjs';
import {library} from '../src/library.mjs';

const tick=()=>new Promise(r=>setImmediate(r));
const appId='cli_test',tenant='company',me='ou_owner',a='ou_memberA',b='ou_memberB';
const meta={tenant,senderTenant:tenant,appId};
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'dw-team-'));
  const store=conversationStore({dir,crypt:async x=>x});
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const calls=[],reads=[];
  const opts={appId,store,prefsDir:dir,account:async()=>({openId:me,tenant}),check:async()=>me,
    openLibrary:()=>undefined,
    read:async s=>{reads.push(s.url);return {revision:1,content:'资料'};},
    ask:async(p,onText,r)=>{
      calls.push(p);
      if(p.specified) await r.tools.find(x=>x.name==='feishu_search').execute('t',{doc:p.sources[0].id,keywords:['资料']});
      return {answer:'答'+p.question,usage:{}};
    }};
  const service=(extra={})=>{
    const team=createTeam({...opts,...extra});
    return (id,msg,info=meta)=>team.respond(id,msg,undefined,undefined,info);
  };
  return {opts,dir,service,calls,reads};
}
test('SDK event from a colleague gets a bound reply, repeated events and groups are ignored',async t=>{
  const {opts}=fixture(t),replies=[],reports=[];
  const report=e=>reports.push(e);
  const h=handlers({...createTeam({...opts,report}),report,reply:async p=>{replies.push(p);return {code:0};}});
  const sdk=new Lark.EventDispatcher({loggerLevel:Lark.LoggerLevel.error}).register(h);
  const send=(message_id,chat_type)=>sdk.invoke({schema:'2.0',
    header:{event_type:'im.message.receive_v1',event_id:'e'+message_id,app_id:appId,tenant_key:tenant},
    event:{sender:{sender_type:'user',sender_id:{open_id:a},tenant_key:tenant},
      message:{message_type:'text',message_id,chat_type,content:'{"text":"/help"}'}}},{needCheck:true});
  await send('one','p2p');await send('one','p2p');await send('two','group');await tick();
  assert.equal(replies.length,1);
  assert.equal(replies[0].path.message_id,'one');
  assert.match(replies[0].data.content,/达尔肤目录内文档/);
  assert.ok(reports.includes('member_request'));
});
test('missing or mismatched identity and changed CLI login cannot access the model',async t=>{
  const f=fixture(t),run=f.service();
  for(const other of [{},{tenant:'other'},{tenant,senderTenant:'other'},{tenant,appId:'cli_other'}]){
    assert.match(await run(a,'提问',other),/企业内部|发送身份/);
  }
  const switched=f.service({check:async()=>a});
  assert.match(await switched(a,'提问'),/授权/);
  assert.equal(f.calls.length,0);
});
test('catalog only for colleagues, with owner links and history kept separate',async t=>{
  const f=fixture(t),run=f.service();
  const privateURL='https://example.feishu.cn/docx/NotShared';
  assert.match(await run(a,privateURL),/团队模式/);
  assert.match(await run(a,catalog[1].url+' '+privateURL),/团队模式/);
  assert.equal(f.reads.length,0);
  await run(me,privateURL);
  await run(a,catalog[1].redirect+'?from=share');
  assert.deepEqual(f.reads,[privateURL,catalog[1].url]);
  assert.deepEqual(f.calls[1].history,[]);
  await run(b,'继续');
  assert.deepEqual(f.calls[2].history,[]);
  assert.equal(f.reads.length,2);
});
test('simultaneous users keep their own history, preferences and reset across restart',async t=>{
  const f=fixture(t),run=f.service();
  await run(a,'/偏好 平台=抖音');
  await Promise.all([run(a,'甲'),run(b,'乙'),run(me,'丙')]);
  const after=f.service();
  await after(a,'继续甲');
  assert.equal(f.calls.at(-1).history[0].question,'甲');
  assert.equal(f.calls.at(-1).preferences.平台,'抖音');
  await after(a,'/new');
  await after(b,'继续乙');
  assert.equal(f.calls.at(-1).history[0].question,'乙');
  assert.deepEqual(f.calls.at(-1).preferences,{});
  await after(a,'现在呢');
  assert.deepEqual(f.calls.at(-1).history,[]);
  assert.equal(f.calls.at(-1).preferences.平台,'抖音');
  await after(me,'继续丙');
  assert.equal(f.calls.at(-1).history[0].question,'丙');
});
test('five simultaneous users, FIFO per sender, bounded queue and recovery on failure',async()=>{
  const queue=teamQueue(),gate=Promise.withResolvers(),started=[];
  const run=(id,q)=>queue(id,q,undefined,async()=>{
    started.push(q);
    if(q==='first'){await gate.promise;throw Error('offline');}
    await gate.promise;
  },msg=>msg);
  const jobs=[assert.rejects(run(a,'first'),/offline/),run(a,'second'),run(a,'third'),run(a,'fourth')];
  assert.match(run(a,'fifth'),/未加入/);
  for(let i=0;i<5;i++) jobs.push(run('person'+i,'q'+i));
  await tick();
  assert.deepEqual(started,['first','q0','q1','q2','q3']);
  gate.resolve();await Promise.all(jobs);
  assert.deepEqual(started.filter(x=>!x.startsWith('q')),['first','second','third','fourth']);
  assert.ok(started.includes('q4'));
});
test('images lock before checking the selected row, while unrelated text still runs',async t=>{
  const {opts,dir}=fixture(t);
  const row={record_id:'recX',fields:{创意标题:'实验',使用状态:['待使用']}};
  const db=library({dir,config:{base:'baseA',tables:{可视化灵感库:'tblA'}},api:{
    listRecords:async()=>({items:[row]}),getRecord:async()=>row,
    updateRecord:async(_base,_table,_id,fields)=>Object.assign(row.fields,fields)
  }});
  const gate=Promise.withResolvers(),outputs=[];
  let images=0;
  const team=createTeam({...opts,openLibrary:()=>db,generate:async()=>{images++;await gate.promise;return Buffer.from('ok');}});
  const request=(id,msg)=>team.schedule(id,msg,undefined,()=>team.respond(id,msg,undefined,async()=>outputs.push(id),meta));
  await Promise.all([request(a,'/灵感'),request(b,'/灵感')]);
  const one=request(a,'/生图 灵感1'),two=request(b,'/生图 灵感1'),follow=request(b,'继续');
  assert.match(await request(me,'普通消息'),/答普通消息/);
  assert.equal(images,1);
  gate.resolve();
  assert.match(await one,/已标记/);
  assert.match(await two,/已变动/);
  assert.match(await follow,/答继续/);
  assert.equal(images,1);
  assert.deepEqual(outputs,[a]);
});
test('standalone greeting after identity checks skips progress and Pi, mixed question goes to Pi',async t=>{
 const {opts,calls}=fixture(t),team=createTeam(opts);
 const progress={begin(){assert.fail('unexpected progress')}};
 for(const msg of ['你好','您好！','hello','在吗？'])assert.match(await team.respond(a,msg,progress,undefined,meta),/我在/);
 assert.match(await team.respond(a,'你好',progress,undefined,{...meta,tenant:'x',senderTenant:'x'}),/内部/);
 assert.equal(calls.length,0);
 await team.respond(a,'你好，帮我查神经酰胺',undefined,undefined,meta);
 assert.equal(calls.length,1);
});
